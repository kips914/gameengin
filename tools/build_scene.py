#!/usr/bin/env python3
"""Compile a validated visual-editor scene into the existing native demo runtime.

Both toolchains must be installed. Android uses a persistent DEVELOPMENT signing key;
these builds are not Play Store releases. Work happens in a temporary copy, so neither
source files nor the checked-in demo binaries are overwritten.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent


def validate(data):
    if not isinstance(data, dict) or data.get('format') != 'AstraForgeScene' or type(data.get('version')) is not int or data.get('version') not in (1, 2, 3, 4):
        raise ValueError('Unsupported project format or version')
    name = data.get('name')
    if not isinstance(name, str) or len(name) > 100:
        raise ValueError('Invalid project name')
    env = data.get('environment')
    if not isinstance(env, dict):
        raise ValueError('Invalid environment')
    def number(x, lo, hi):
        if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or not lo <= x <= hi:
            raise ValueError('Number outside supported range')
        return x
    def integer(x, lo, hi):
        if type(x) is not int or not lo <= x <= hi:
            raise ValueError('Integer outside supported range')
        return x
    integer(env.get('map'), 0, 4)
    number(env.get('sunAzimuth'), -360, 360)
    number(env.get('sunElevation'), 8, 85)
    objects = data.get('objects')
    if not isinstance(objects, list) or len(objects) > 256:
        raise ValueError('Expected at most 256 objects')
    if data.get('assets', []) != []:
        raise ValueError('Native build does not yet support imported models; use Web preview')
    ids = set()
    for obj in objects:
        if not isinstance(obj, dict): raise ValueError('Invalid object')
        if obj.get('assetId') is not None:
            raise ValueError('Native build does not yet support imported models; use Web preview')
        if obj.get('parentId') is not None or obj.get('components', []) != []:
            raise ValueError('Native build does not yet support hierarchy or components; remove them or use the Web preview')
        ident = obj.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', ident) or ident in ids:
            raise ValueError('Invalid or duplicate ID')
        ids.add(ident)
        if not isinstance(obj.get('name'), str) or not obj['name'].strip() or len(obj['name']) > 100:
            raise ValueError('Invalid object name')
        integer(obj.get('shape'), 0, 5); integer(obj.get('material'), 0, 9)
        if 'visible' in obj and not isinstance(obj['visible'], bool): raise ValueError('Invalid visibility')
        for key, lo, hi in [('position',-1000,1000),('rotation',-36000,36000),('scale',0.01,100)]:
            v = obj.get(key)
            if not isinstance(v, list) or len(v) != 3: raise ValueError('Invalid vector')
            for n in v: number(n,lo,hi)
    return data


def fl(n):
    # Always a decimal literal; only validated finite numbers are interpolated.
    return f'{float(n):.7f}f'


def cpp_header(data):
    env = data['environment']
    lines=['#pragma once', 'struct AstraProjectObject { int shape, material; float p[3], r[3], s[3]; bool visible; };',
           f"static constexpr int ASTRA_PROJECT_MAP={env['map']};",
           f"static constexpr float ASTRA_PROJECT_AZ={fl(env['sunAzimuth'])}, ASTRA_PROJECT_EL={fl(env['sunElevation'])};",
           f"static constexpr int ASTRA_PROJECT_COUNT={len(data['objects'])};", 'static const AstraProjectObject ASTRA_PROJECT_OBJECTS[] = {']
    for o in data['objects']:
        groups = ['{'+','.join(fl(x) for x in o[k])+'}' for k in ('position','rotation','scale')]
        lines.append('{%d,%d,%s,%s,%s,%s},' % (o['shape'],o['material'],*groups,'true' if o.get('visible', True) else 'false'))
    if not data['objects']: lines.append('{0,0,{0,0,0},{0,0,0},{1,1,1},false},')
    return '\n'.join(lines+['};',''])


def java_bootstrap(data):
    e=data['environment']
    lines=['package com.astraforge.engine.core;', 'import com.astraforge.engine.graphics.Material;', 'import com.astraforge.engine.math.Quat;',
           'public final class AstraProjectBootstrap {', '  public static void apply(AstraEngine e) {',
           f"    e.loadMap({e['map']}); e.setTrafficLoadLevel(0);",
           f"    e.scene.sunAzimuthDeg={fl(e['sunAzimuth'])}; e.scene.sunElevationDeg={fl(e['sunElevation'])}; e.scene.updateSunVector();",
           '    e.heroEntity.visible=false; for (Entity s : e.satellites) s.visible=false;']
    for i,o in enumerate(data['objects']):
        p,r,s=(o[k] for k in ('position','rotation','scale'))
        lines += [f"    Entity a{i}=new Entity(e.scene.allocateId(), \"Object {i+1}\", {o['shape']}, Material.createByPresetIndex({o['material']}));",
                  f"    a{i}.position.set({','.join(map(fl,p))}); a{i}.scale.set({','.join(map(fl,s))});"]
        for axis,degree in zip(((1,0,0),(0,1,0),(0,0,1)),r):
            x,y,z=axis
            lines.append(f"    a{i}.rotation.mulLeft(new Quat().setFromAxisAngle({x}f,{y}f,{z}f,{fl(degree * math.pi / 180)}));")
        lines += [f"    a{i}.visible={'true' if o.get('visible',True) else 'false'}; e.scene.addEntity(a{i});"]
    return '\n'.join(lines+['  }','}',''])


def build(data, target, out, keystore=None):
    validate(data)
    out=Path(out).resolve(); out.parent.mkdir(parents=True, exist_ok=True)
    if target not in ('exe', 'apk'): raise ValueError('Unknown target')
    with tempfile.TemporaryDirectory(prefix='astraforge-scene-') as tmp:
        work=Path(tmp)
        for name in ('tools','pc-benchmark','android-test-app'):
            shutil.copytree(ROOT/name,work/name,ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copytree(ROOT/'engine'/'android',work/'engine'/'android')
        env=os.environ.copy()
        if target == 'exe':
            header=work/'scene_generated.hpp'; header.write_text(cpp_header(data),encoding='utf-8')
            env['ASTRA_PROJECT_HEADER']=str(header)
            cmd=['bash',str(work/'tools'/'build_pc_exe.sh')]; built=work/'AstraForge3D-Studio-PC.exe'
        else:
            java=work/'engine/android/com/astraforge/engine/core/AstraProjectBootstrap.java'
            java.write_text(java_bootstrap(data),encoding='utf-8')
            env['ASTRA_APK_WORK_DIR']=str(work/'apk-build')
            if keystore: env['ASTRA_DEBUG_KEYSTORE']=str(Path(keystore).resolve())
            cmd=['bash',str(work/'tools'/'build_apk.sh')]; built=work/'AstraForge3D-TestApp.apk'
        subprocess.run(cmd, cwd=work, env=env, check=True)
        shutil.copyfile(built,out)
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path); parser.add_argument('--target', choices=['exe','apk'],required=True)
    parser.add_argument('--out', type=Path,required=True)
    parser.add_argument('--debug-keystore',type=Path,help='Persistent DEVELOPMENT signing key (APK only). Never use for production.')
    args=parser.parse_args()
    if args.project.stat().st_size > 1048576: parser.error('Project exceeds 1 MB')
    try:
        print('Built:',build(json.loads(args.project.read_text(encoding='utf-8')),args.target,args.out,args.debug_keystore))
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1,f'Build failed: {exc}\n')

if __name__=='__main__': main()
