#!/usr/bin/env python3
"""Compile a validated visual-editor scene into the existing native demo runtime.

Both toolchains must be installed. Android uses a persistent DEVELOPMENT signing key;
these builds are not Play Store releases. Work happens in a temporary copy, so neither
source files nor the checked-in demo binaries are overwritten.
"""
import argparse
import base64
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import struct
import tempfile

ROOT = Path(__file__).resolve().parent.parent
# Keep in sync with the editor file and build-request limits.
MAX_PROJECT_BYTES = 16 * 1024 * 1024

# Match the editor import guard. Unknown metadata is scanned too: duplicate
# keys there must not silently change meaning when re-serialized or built.
MAX_PROJECT_JSON_DEPTH = 128
MAX_PROJECT_JSON_KEYS = 100000


def parse_project_json(raw):
    """Parse bounded UTF-8 JSON, rejecting duplicate keys before building.

    This is a syntax/ambiguity guard, not the scene schema validator. Positions
    in diagnostics are 1-based Python Unicode character positions, not bytes.
    """
    if not isinstance(raw, bytes): raise ValueError('Expected UTF-8 project bytes')
    if len(raw) > MAX_PROJECT_BYTES: raise ValueError('Project exceeds 16 MiB')
    text=raw.decode('utf-8')
    stack=[]  # None for array; dict for an object and its keys
    keys=0;i=0;length=len(text)
    while i<length:
        ch=text[i]
        if ch=='"':
            start=i;i+=1
            while i<length:
                if text[i]=='\\': i+=2;continue
                if text[i]=='"': i+=1;break
                i+=1
            current=stack[-1] if stack else None
            if current is not None and current['expect_key']:
                keys+=1
                if keys>MAX_PROJECT_JSON_KEYS: raise ValueError('Too many JSON keys (maximum %d)' % MAX_PROJECT_JSON_KEYS)
                key=json.loads(text[start:i])
                if key in current['keys']:
                    label=json.dumps(key[:80]+('...' if len(key)>80 else ''),ensure_ascii=True)
                    raise ValueError('Duplicate JSON key %s (character %d)' % (label,start+1))
                current['keys'].add(key);current['expect_key']=False
            continue
        if ch in '{[':
            if len(stack)>=MAX_PROJECT_JSON_DEPTH: raise ValueError('JSON nesting exceeds %d levels' % MAX_PROJECT_JSON_DEPTH)
            stack.append({'keys':set(),'expect_key':True} if ch=='{' else None)
        elif ch in '}]':
            # Leave structural correctness to json.loads below.
            if stack: stack.pop()
        elif ch==',' and stack and stack[-1] is not None: stack[-1]['expect_key']=True
        i+=1
    def invalid_constant(token): raise ValueError('Invalid JSON constant: '+token)
    return json.loads(text,parse_constant=invalid_constant)


def read_project_file(path):
    """Bound the read even if the input file grows after a size check."""
    with path.open('rb') as source: raw=source.read(MAX_PROJECT_BYTES+1)
    return parse_project_json(raw)


def check_output_is_not_source(project_path, out_path):
    """Prevent the CLI from overwriting the source project, including aliases."""
    source=Path(project_path);output=Path(out_path)
    if source.resolve()==output.resolve() or (output.exists() and os.path.samefile(source,output)):
        raise ValueError('Output must not overwrite the source project')


def publish_build_atomically(built, out):
    """Copy a successful build beside its destination, then replace it.

    Before replacement, a copy/flush failure leaves the destination intact.
    The caller resolves the destination and creates its parent first. A process
    killed mid-build can leave a private staging directory; power-loss durability
    and filesystem-specific rename behaviour are not guaranteed.
    """
    built=Path(built);out=Path(out)
    # shutil.copyfile used to preserve an existing output's ordinary mode bits.
    # Exclude special bits; the new inode must not inherit setuid/setgid/sticky.
    try: previous_mode=stat.S_IMODE(out.stat().st_mode) & 0o777
    except FileNotFoundError: previous_mode=None
    with tempfile.TemporaryDirectory(prefix='.astraforge-output-',dir=out.parent) as temp:
        staged=Path(temp)/'artifact'
        # 'xb' applies the caller's umask for a new file, unlike mkstemp's 0600.
        with built.open('rb') as source, staged.open('xb') as destination:
            shutil.copyfileobj(source,destination,1024*1024)
            destination.flush()
            os.fsync(destination.fileno())
        if previous_mode is not None: os.chmod(staged,previous_mode)
        os.replace(staged,out)


def component(obj, kind):
    return next((c for c in obj.get('components', []) if isinstance(c, dict) and c.get('type') == kind), None)


def validate_clip(clip, number):
    duration=number(clip.get('duration'),0.05,600)
    keys=clip.get('keys')
    if type(clip.get('loop')) is not bool or not isinstance(keys,list) or not 2<=len(keys)<=64:
        raise ValueError('Invalid animation keys or loop')
    previous=-1
    for key in keys:
        if not isinstance(key,dict): raise ValueError('Invalid animation key')
        t=number(key.get('time'),0,duration)
        if t<=previous: raise ValueError('Animation key times must increase')
        previous=t
        for field,lo,hi in [('position',-1000,1000),('rotation',-36000,36000),('scale',0.01,100)]:
            v=key.get(field)
            if not isinstance(v,list) or len(v)!=3: raise ValueError('Invalid animation key vector')
            for n in v: number(n,lo,hi)
    if keys[0]['time']!=0 or keys[-1]['time']!=duration: raise ValueError('Animation keys must start at zero and end at duration')


def validate(data, check_meshes=True):
    if not isinstance(data, dict) or data.get('format') != 'AstraForgeScene' or type(data.get('version')) is not int or data.get('version') not in (1, 2, 3, 4, 5, 6, 7):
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
    assets=data.get('assets', [])
    if not isinstance(assets,list) or len(assets)>8: raise ValueError('Invalid model assets')
    if data['version']<3 and assets: raise ValueError('Model assets require scene version 3 or newer')
    asset_ids=set(); total_chars=0
    for asset in assets:
        if not isinstance(asset,dict): raise ValueError('Invalid model asset')
        if 'gltfMaterial' in asset and data['version']<5: raise ValueError('glTF material requires scene version 5')
        ident=asset.get('id');name=asset.get('name');source=asset.get('source')
        if not isinstance(ident,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}',ident) or ident in asset_ids: raise ValueError('Invalid or duplicate asset ID')
        if not isinstance(name,str) or not name.strip() or len(name)>100 or asset.get('format')!='obj' or not isinstance(source,str): raise ValueError('Invalid OBJ asset')
        total_chars+=len(source)
        if total_chars>512*1024 or not source: raise ValueError('OBJ asset size exceeds limit')
        asset_ids.add(ident)
    ids = set();script_count=0;script_bytes=0;camera_count=0
    for obj in objects:
        if not isinstance(obj, dict): raise ValueError('Invalid object')
        asset_id=obj.get('assetId')
        if asset_id is not None and (data['version']<3 or not isinstance(asset_id,str) or asset_id not in asset_ids):
            raise ValueError('Model asset ID not found or unsupported scene version')
        components = obj.get('components', [])
        if not isinstance(components, list) or len(components) > 1:
            raise ValueError('Native build does not yet support these components')
        if components:
            clip = components[0]
            if isinstance(clip,dict) and clip.get('type') == 'Camera' and data['version']>=7:
                camera_count+=1
                if camera_count>1 or asset_id is not None: raise ValueError('Scene supports one camera without a model')
                number(clip.get('fov'),25,100)
            elif isinstance(clip,dict) and clip.get('type') == 'RigidBody':
                if clip.get('mode') not in ('dynamic','static') or not all(k in clip for k in ('mass','restitution','friction')):
                    raise ValueError('Native build does not yet support this component or invalid RigidBody')
                number(clip['mass'],0.05,10000);number(clip['restitution'],0,1);number(clip['friction'],0,1)
                if obj.get('assetId') is None and (obj.get('shape') != 1 if clip['mode']=='dynamic' else obj.get('shape') not in (0,1,4)):
                    raise ValueError('Native physics supports dynamic spheres, static Box, Sphere or Capsule primitives, and OBJ sphere proxies only')
                scale=obj.get('scale')
                if obj.get('parentId') is not None or not isinstance(scale,list) or len(scale)!=3:
                    raise ValueError('Native physics bodies must be root objects with uniform scale')
                for n in scale: number(n,0.15,100)
                if max(scale)-min(scale)>1e-6: raise ValueError('Native physics bodies require uniform scale')
            elif isinstance(clip,dict) and clip.get('type')=='Script' and data['version']>=6:
                source=clip.get('source')
                if not isinstance(source,str) or not source or '\0' in source: raise ValueError('Invalid script source')
                try: raw=source.encode('utf-8')
                except UnicodeEncodeError as exc: raise ValueError('Invalid script Unicode') from exc
                if len(raw)>65536: raise ValueError('Script source exceeds 64 KiB UTF-8')
                script_count+=1;script_bytes+=len(raw)
                if script_count>16 or script_bytes>256*1024: raise ValueError('Scene script limit exceeded')
            elif not isinstance(clip, dict) or clip.get('type') != 'TransformAnimation' or data['version'] < 4:
                raise ValueError('Native build does not yet support this component')
            if clip['type'] == 'TransformAnimation':
                validate_clip(clip, number)
        parent = obj.get('parentId')
        if parent is not None and (not isinstance(parent, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', parent)):
            raise ValueError('Invalid parent ID')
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
    # Physics roots may not have children, matching the Web editor's contract.
    bodies={o['id'] for o in objects if component(o,'RigidBody')}
    if any(o.get('parentId') in bodies for o in objects): raise ValueError('A physics body cannot have children')
    dynamic=sum(1 for o in objects if (component(o,'RigidBody') or {}).get('mode')=='dynamic')
    static=len(bodies)-dynamic
    if dynamic>128 or static>127: raise ValueError('Native physics supports at most 128 dynamic spheres and 127 static colliders')
    # Validate parent links and bounds as part of validation; never silently drop hierarchy.
    flattened=flatten_scene(data)
    camera_pose(data, flattened)
    validate_animation_bounds(data)
    if assets and check_meshes: prepare_project_meshes(data)
    return data


def prepare_project_meshes(data):
    """Compile editor OBJ to exactly the Web parser's normalized vertex/index buffers."""
    assets=data.get('assets',[])
    if not assets: return []
    try:
        proc=subprocess.run(['node','--experimental-default-type=module',str(ROOT/'tools/prepare_project_meshes.mjs')],
            input=json.dumps([{'source':a['source'],**({'gltfMaterial':a['gltfMaterial']} if 'gltfMaterial' in a else {})} for a in assets],ensure_ascii=False),text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=60)
        meshes=json.loads(proc.stdout)
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired, ValueError) as exc:
        detail=exc.stderr if isinstance(exc,subprocess.CalledProcessError) else str(exc)
        raise ValueError('Model conversion failed (requires Node.js): '+str(detail)[-1000:]) from exc
    if len(meshes)!=len(assets): raise ValueError('Unexpected model conversion output')
    return meshes


def prepare_project_primitives(data):
    # Only embed primitive types actually used by non-asset objects.
    shapes=sorted({o['shape'] for o in data['objects'] if not o.get('assetId')})
    if not shapes: return []
    try:
        proc=subprocess.run(['node','--experimental-default-type=module',str(ROOT/'tools/prepare_project_primitives.mjs')],
                            input=json.dumps(shapes),text=True,capture_output=True,check=True,timeout=60)
        return json.loads(proc.stdout)
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired, ValueError) as exc:
        raise ValueError('Cannot generate native primitive geometry: '+str(exc)) from exc


@lru_cache(maxsize=1)
def prepare_project_materials():
    """Read canonical editor preset parameters rather than divergent demo presets."""
    try:
        proc=subprocess.run(['node','--experimental-default-type=module',str(ROOT/'tools/prepare_project_materials.mjs')],
                            text=True,capture_output=True,check=True,timeout=30)
        materials=json.loads(proc.stdout)
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired, ValueError) as exc:
        raise ValueError('Cannot generate native material presets: '+str(exc)) from exc
    if not isinstance(materials,list) or len(materials)!=10: raise ValueError('Invalid native material presets')
    return materials


def mesh_bytes(mesh):
    vertices=mesh['vertices'];indices=mesh['indices']
    return b'AFM1'+struct.pack('>II',len(vertices)//8,len(indices))+struct.pack('>%sf'%len(vertices),*vertices)+struct.pack('>%sI'%len(indices),*indices)


def multiply(a, b):
    return [sum(a[k*4+r] * b[c*4+k] for k in range(4)) for c in range(4) for r in range(4)]


def local_matrix(obj):
    # Match Web's X, then Y, then Z Euler rotation (Rz * Ry * Rx), column-major.
    x,y,z = (math.radians(v) for v in obj['rotation'])
    cx,sx,cy,sy,cz,sz = math.cos(x),math.sin(x),math.cos(y),math.sin(y),math.cos(z),math.sin(z)
    a,b,c = obj['scale']; px,py,pz = obj['position']
    return [cy*cz*a, cy*sz*a, -sy*a, 0.0,
            (sx*sy*cz-cx*sz)*b, (sx*sy*sz+cx*cz)*b, sx*cy*b, 0.0,
            (cx*sy*cz+sx*sz)*c, (cx*sy*sz-sx*cz)*c, cx*cy*c, 0.0,
            px,py,pz,1.0]


def flatten_scene(data):
    """Bake static hierarchy to full world matrices; no decomposition/shear loss."""
    objects=data['objects']; by_id={o['id']:o for o in objects}; out={}; visiting=set()
    def resolve(o):
        ident=o['id']
        if ident in out: return out[ident]
        if ident in visiting: raise ValueError('Cycle in scene hierarchy')
        visiting.add(ident); matrix=local_matrix(o); visible=o.get('visible',True)
        parent=o.get('parentId')
        if parent is not None:
            if parent not in by_id: raise ValueError('Parent ID not found')
            parent_matrix, parent_visible=resolve(by_id[parent])
            matrix=multiply(parent_matrix,matrix);visible=visible and parent_visible
        if any(not math.isfinite(x) or abs(x)>1e9 for x in matrix):
            raise ValueError('Hierarchy produces a world transform outside native limits')
        # Extremely small or nearly singular matrices make inverse-transpose shader normals undefined.
        a,b,c,d,e,f,g,h,i=matrix[0],matrix[4],matrix[8],matrix[1],matrix[5],matrix[9],matrix[2],matrix[6],matrix[10]
        determinant=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)
        if not math.isfinite(determinant) or abs(determinant)<1e-12: raise ValueError('Hierarchy has a singular or very small world scale')
        visiting.remove(ident);out[ident]=(matrix,visible);return out[ident]
    return [resolve(o) for o in objects]


def camera_pose(data, flattened=None):
    """Match the Web preview's initial, roll-free camera; world-space target is distant
    enough to keep its direction stable in native float32 view calculations."""
    flattened=flatten_scene(data) if flattened is None else flattened
    for o,(m,_) in zip(data['objects'],flattened):
        camera=component(o,'Camera')
        if not camera: continue
        x,y,z=m[12:15]; dx,dy,dz=m[8:11]
        length=math.hypot(dx,dy,dz)
        if length<1e-12 or not math.isfinite(length): raise ValueError('Invalid scene camera direction')
        if max(abs(x),abs(y),abs(z))>100000: raise ValueError('Scene camera world position exceeds native limit of 100000')
        yaw=math.atan2(dx,dz)
        pitch=max(-1.569,min(1.569,math.atan2(dy,math.hypot(dx,dz))))
        cp=math.cos(pitch)
        direction=(cp*math.sin(yaw),math.sin(pitch),cp*math.cos(yaw))
        # Target distance does not change the view. It avoids cancellation at large positions.
        return (x,y,z,*(v-1024*d for v,d in zip((x,y,z),direction)),camera['fov'])
    return None


def ordered_objects(data):
    by_id={o['id']:o for o in data['objects']}; result=[]; seen=set()
    def add(o):
        if o['id'] in seen: return
        if o.get('parentId') is not None: add(by_id[o['parentId']])
        seen.add(o['id']);result.append(o)
    for obj in data['objects']: add(obj)
    return result


def validate_animation_bounds(data):
    # Conservative bounds cover all key times, not just sampled frames. The
    # spectral norm of R*S is max(scale); products bound hierarchical shear.
    if not any(component(o,'TransformAnimation') for o in data['objects']): return
    bounds={}
    for o in ordered_objects(data):
        clip=component(o,'TransformAnimation')
        keys=clip['keys'] if clip else []
        max_scale=max(o['scale'][i] * (max(k['scale'][i] for k in keys) if keys else 1) for i in range(3))
        min_det=math.prod(o['scale'][i] * (min(k['scale'][i] for k in keys) if keys else 1) for i in range(3))
        pos_bound=math.sqrt(sum((abs(o['position'][i])+(max(abs(k['position'][i]) for k in keys) if keys else 0))**2 for i in range(3)))
        parent=bounds.get(o.get('parentId'),(1.0,1.0,0.0))
        bound=(parent[0]*max_scale,parent[1]*min_det,parent[2]+parent[0]*pos_bound)
        if not all(math.isfinite(v) for v in bound) or bound[0]>1e9 or bound[2]>1e9 or bound[1]<1e-12:
            raise ValueError('Animated hierarchy may exceed native transform limits')
        bounds[o['id']]=bound


def matrix_float(n):
    # Nine significant digits are enough for a round-trip IEEE 32-bit value.
    text=f'{float(n):.9g}'
    if '.' not in text and 'e' not in text: text += '.0'
    return text+'f'


def fl(n):
    # Always a decimal literal; only validated finite numbers are interpolated.
    return f'{float(n):.7f}f'


def array_float(values):
    return '{'+','.join(map(matrix_float, values))+'}'


def physics_data(objects, assets, meshes):
    """Shared fixed-step inputs for the native scene sphere prototype.

    OBJ/glTF geometry uses the same approximate bounding sphere as Web.
    """
    bodies=[];indices=[];types=[];shapes=[];materials=[]
    radii={a['id']:m['boundingRadius'] for a,m in zip(assets,meshes)}
    for i,o in enumerate(objects):
        body=component(o,'RigidBody')
        if not body: continue
        scale=o['scale'][0];x,y,z=(math.radians(a)*0.5 for a in o['rotation'])
        sx,cx,sy,cy,sz,cz=math.sin(x),math.cos(x),math.sin(y),math.cos(y),math.sin(z),math.cos(z)
        q=[sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz]
        asset=o.get('assetId')
        radius=max(0.001,radii[asset]*scale) if asset is not None else .68*scale
        if body['mode']=='dynamic':
            indices.append(i);bodies.extend(o['position']+[0,0,0,0,0,0,radius,1/body['mass'],body['restitution'],body['friction']])
        else:
            shape=1 if asset is not None else o['shape'];types.append({0:0,1:1,4:2}[shape])
            parameters=([.62*scale]*3 if shape==0 else [radius,0,0] if shape==1 else [.45*scale,.34*scale,0])
            shapes.extend(o['position']+q+parameters)
            materials.extend([body['restitution'],body['friction']])
    # Common Web-physics floor, intentionally independent of map structures.
    if bodies or types:
        types.append(0);shapes.extend([0,-11.15,0,0,0,0,1,10000,10,10000]);materials.extend([1,0.5])
    return bodies,indices,types,shapes,materials


def cpp_header(data, meshes=None):
    env=data['environment']; objects=ordered_objects(data)
    meshes=meshes if meshes is not None else prepare_project_meshes(data)
    asset_indices={a['id']:i for i,a in enumerate(data.get('assets',[]))}
    matrices={o['id']:v for o,v in zip(data['objects'],flatten_scene(data))}
    indices={o['id']:i for i,o in enumerate(objects)}
    has_anim=any(component(o,'TransformAnimation') for o in objects)
    scripts=[(i,component(o,'Script')['source'].encode('utf-8')) for i,o in enumerate(objects) if component(o,'Script')]
    camera=camera_pose(data)
    lines=['#pragma once', '#include "engine/native/project_animation.hpp"']
    if scripts: lines.append('#include "engine/native/project_script_scene.hpp"')
    lines += [
           'struct AstraProjectObject { int shape, material, asset; float model[16]; bool visible; };',
           f"static constexpr int ASTRA_PROJECT_MAP={env['map']};",
           f"static constexpr float ASTRA_PROJECT_AZ={fl(env['sunAzimuth'])}, ASTRA_PROJECT_EL={fl(env['sunElevation'])};",
           f"static constexpr int ASTRA_PROJECT_COUNT={len(objects)};",
           f"static constexpr bool ASTRA_PROJECT_HAS_CAMERA={'true' if camera else 'false'};",
           'static constexpr float ASTRA_PROJECT_CAMERA[7] = '+array_float(camera or (0,0,0,0,0,-1,48))+';',
           f"static constexpr bool ASTRA_PROJECT_ANIM={'true' if has_anim else 'false'};",
           f"static constexpr int ASTRA_PROJECT_SCRIPT_COUNT={len(scripts)};",
           'static const AstraProjectObject ASTRA_PROJECT_OBJECTS[] = {']
    for o in objects:
        matrix,visible=matrices[o['id']]
        lines.append('{%d,%d,%d,%s,%s},' % (o['shape'],o['material'],asset_indices.get(o.get('assetId'),-1),array_float(matrix),'true' if visible and not component(o,'Camera') else 'false'))
    if not objects: lines.append('{0,0,-1,{1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1},false},')
    lines.append('};')
    lines.append('struct AstraProjectPreset { float albedo[3], metallic, roughness, transmission, ior, clearcoat, emissive[3]; int pattern; };')
    lines.append('static const AstraProjectPreset ASTRA_PROJECT_PRESETS[] = {')
    for m in prepare_project_materials():
        lines.append('{%s,%s,%s,%s,%s,%s,%s,%d},' % (array_float(m['albedo']),matrix_float(m['metallic']),matrix_float(m['roughness']),matrix_float(m['transmission']),matrix_float(m['ior']),matrix_float(m['clearcoat']),array_float(m['emissive']),m['patternType']))
    lines.append('};')
    body_data,body_indices,static_types,static_data,static_materials=physics_data(objects,data.get('assets',[]),meshes)
    lines.append(f'static constexpr int ASTRA_PHYSICS_COUNT={len(body_indices)}, ASTRA_PHYSICS_STATIC_COUNT={len(static_types)};')
    lines.append('static const float ASTRA_PHYSICS_BODIES[] = '+array_float(body_data or [0])+';')
    lines.append('static const int ASTRA_PHYSICS_ENTITIES[] = {'+','.join(map(str,body_indices or [0]))+'};')
    static_entities=[i for i,o in enumerate(objects) if (component(o,'RigidBody') or {}).get('mode')=='static']
    if static_types: static_entities.append(-1) # implicit floor
    lines.append('static const int ASTRA_PHYSICS_STATIC_ENTITIES[] = {'+','.join(map(str,static_entities or [-1]))+'};')
    lines.append('static const int ASTRA_PHYSICS_TYPES[] = {'+','.join(map(str,static_types or [0]))+'};')
    lines.append('static const float ASTRA_PHYSICS_STATICS[] = '+array_float(static_data or [0])+';')
    lines.append('static const float ASTRA_PHYSICS_MATERIALS[] = '+array_float(static_materials or [0])+';')
    primitives=prepare_project_primitives(data)
    for primitive in primitives:
        i=primitive['shape']
        lines.append(f'static const float ASTRA_PRIMITIVE_VERTICES_{i}[] = '+array_float(primitive['vertices'])+';')
        lines.append(f'static const unsigned int ASTRA_PRIMITIVE_INDICES_{i}[] = {{'+','.join(map(str,primitive['indices']))+'};')
    lines.append('struct AstraPrimitiveMesh { const float* vertices; int vertexValues; const unsigned int* indices; int indexCount; };')
    lines.append('static const AstraPrimitiveMesh ASTRA_PRIMITIVES[6] = {')
    shapes={p['shape']:p for p in primitives}
    for i in range(6):
        p=shapes.get(i)
        lines.append(f'{{ASTRA_PRIMITIVE_VERTICES_{i},{len(p["vertices"])},ASTRA_PRIMITIVE_INDICES_{i},{len(p["indices"])}}},' if p else '{nullptr,0,nullptr,0},')
    lines.append('};')
    lines.append(f'static constexpr int ASTRA_PROJECT_MESH_COUNT={len(meshes)};')
    for i,mesh in enumerate(meshes):
        lines.append(f'static const float ASTRA_MESH_VERTICES_{i}[] = '+array_float(mesh['vertices'])+';')
        lines.append(f'static const unsigned int ASTRA_MESH_INDICES_{i}[] = {{'+','.join(map(str,mesh['indices']))+'};')
    for i,mesh in enumerate(meshes):
        tex=(mesh.get('material') or {}).get('texture')
        if tex:
            raw=base64.b64decode(tex['uri'].split(',',1)[1],validate=True)
            lines.append(f'static const unsigned char ASTRA_MESH_TEXTURE_{i}[] = {{'+','.join(map(str,raw))+'};')
    lines.append('struct AstraProjectMesh { const float* vertices; int vertexValues; const unsigned int* indices; int indexCount; bool hasMaterial; float color[3], metallic, roughness, emissive[3]; bool doubleSided; const unsigned char* image; int imageSize,width,height,wrapS,wrapT,minFilter,magFilter; };')
    lines.append('static const AstraProjectMesh ASTRA_PROJECT_MESHES[] = {')
    for i,mesh in enumerate(meshes):
        material=mesh.get('material');tex=(material or {}).get('texture')
        color=array_float(material['baseColor']) if material else '{1,1,1}'
        emissive=array_float(material['emissive']) if material else '{0,0,0}'
        tail=('%s,%s,%s,%s,%s,%s' % ('true' if material else 'false',color,matrix_float(material['metallic'] if material else 0),matrix_float(material['roughness'] if material else 1),emissive,'true' if material and material['doubleSided'] else 'false'))
        image=(f'ASTRA_MESH_TEXTURE_{i},sizeof(ASTRA_MESH_TEXTURE_{i}),{tex["width"]},{tex["height"]},{tex["wrapS"]},{tex["wrapT"]},{tex["minFilter"]},{tex["magFilter"]}' if tex else 'nullptr,0,0,0,0,0,0,0')
        lines.append(f'{{ASTRA_MESH_VERTICES_{i},{len(mesh["vertices"])},ASTRA_MESH_INDICES_{i},{len(mesh["indices"])},{tail},{image}}},')
    if not meshes: lines.append('{nullptr,0,nullptr,0,false,{1,1,1},0,1,{0,0,0},false,nullptr,0,0,0,0,0,0,0},')
    lines.append('};')
    for i,o in enumerate(objects):
        clip=component(o,'TransformAnimation')
        if clip:
            lines.append(f'static const AstraAnimationKey ASTRA_KEYS_{i}[] = {{')
            for k in clip['keys']:
                lines.append('{%s,%s,%s,%s},' % (repr(float(k['time'])),array_float(k['position']),array_float(k['rotation']),array_float(k['scale'])))
            lines.append('};')
    lines.append('static const AstraAnimationNode ASTRA_PROJECT_NODES[] = {')
    for i,o in enumerate(objects):
        clip=component(o,'TransformAnimation')
        lines.append('{%d,%s,%s,%s,%s,%s,%d,%s},' % (indices.get(o.get('parentId'),-1),array_float(o['position']),array_float(o['rotation']),array_float(o['scale']),repr(float(clip['duration'])) if clip else '0.0','true' if clip and clip['loop'] else 'false',len(clip['keys']) if clip else 0,f'ASTRA_KEYS_{i}' if clip else 'nullptr'))
    if not objects: lines.append('{-1,{0,0,0},{0,0,0},{1,1,1},0,false,0,nullptr},')
    lines.append('};')
    for i,raw in scripts:
        lines.append(f'static const unsigned char ASTRA_SCRIPT_{i}[] = {{'+','.join(map(str,raw))+'};')
    if scripts:
        lines.append('static const AstraProjectScriptSource ASTRA_PROJECT_SCRIPTS[] = {')
        for i,raw in scripts:lines.append(f'{{{i},ASTRA_SCRIPT_{i},sizeof(ASTRA_SCRIPT_{i})}},')
        lines.append('};')
    return '\n'.join(lines+[''])


def animation_bytes(data):
    """Big-endian animation records, avoiding Java method/constant-pool limits."""
    objects=ordered_objects(data)
    indices={o['id']:i for i,o in enumerate(objects)}
    output=bytearray(b'AFA1'+struct.pack('>I',len(objects)))
    for obj in objects:
        clip=component(obj,'TransformAnimation')
        output.extend(struct.pack('>i9fdBI',indices.get(obj.get('parentId'),-1),
            *(obj['position']+obj['rotation']+obj['scale']),
            clip['duration'] if clip else 0.0,1 if clip and clip['loop'] else 0,len(clip['keys']) if clip else 0))
        if clip:
            for k in clip['keys']:
                output.extend(struct.pack('>d9f',k['time'],*(k['position']+k['rotation']+k['scale'])))
    return bytes(output)


def script_bytes(data):
    records=[(i,component(o,'Script')['source'].encode('utf-8')) for i,o in enumerate(ordered_objects(data)) if component(o,'Script')]
    output=bytearray(b'ASF1'+struct.pack('>I',len(records)))
    for i,raw in records:output.extend(struct.pack('>II',i,len(raw)));output.extend(raw)
    return bytes(output)


def java_bootstrap(data, native_core=False, meshes=None, native_script=False):
    e=data['environment']; objects=ordered_objects(data)
    scripted=any(component(o,'Script') for o in objects)
    if scripted and (not native_core or not native_script): raise ValueError('APK script scene requires --native-core and --native-script-core')
    asset_indices={a['id']:i for i,a in enumerate(data.get('assets',[]))}
    meshes=meshes if meshes is not None else prepare_project_meshes(data)
    matrices={o['id']:v for o,v in zip(data['objects'],flatten_scene(data))}
    indices={o['id']:i for i,o in enumerate(objects)}
    has_anim=any(component(o,'TransformAnimation') for o in objects)
    body_data,body_indices,static_types,static_data,static_materials=physics_data(objects,data.get('assets',[]),meshes)
    if static_types and not native_core: raise ValueError('APK physics requires --native-core and Android NDK')
    lines=['package com.astraforge.engine.core;', 'import com.astraforge.engine.graphics.Material;',
           'public final class AstraProjectBootstrap {', f'  public static boolean scriptsPresent() {{return {str(scripted).lower()};}}', '  public static void apply(AstraEngine e) {',
           f"    e.loadMap({e['map']}); e.setTrafficLoadLevel(0);",
           f"    e.scene.sunAzimuthDeg={fl(e['sunAzimuth'])}; e.scene.sunElevationDeg={fl(e['sunElevation'])}; e.scene.updateSunVector();",
           '    e.heroEntity.visible=false; for (Entity s : e.satellites) s.visible=false;']
    camera=camera_pose(data)
    if camera: lines.append('    e.camera.setProjectView('+','.join(map(matrix_float,camera))+');')
    if asset_indices:
        lines.append(f'    com.astraforge.engine.graphics.Mesh[] meshes = new com.astraforge.engine.graphics.Mesh[{len(asset_indices)}];')
        for i in range(len(asset_indices)): lines.append(f'    meshes[{i}] = com.astraforge.engine.graphics.ProjectMeshLoader.load(e.projectAssetContext, {i});')
        if any(mesh.get('material') for mesh in meshes):
            lines.append(f'    Material[] gltfMaterials=new Material[{len(meshes)}];')
            lines.append(f'    com.astraforge.engine.graphics.ProjectTexture[] gltfTextures=new com.astraforge.engine.graphics.ProjectTexture[{len(meshes)}];')
            for i,mesh in enumerate(meshes):
                m=mesh.get('material')
                if not m: continue
                rgb=','.join(map(matrix_float,m['baseColor']));emissive=','.join(map(matrix_float,m['emissive']))
                lines.append(f'    gltfMaterials[{i}]=new Material("glTF"); gltfMaterials[{i}].albedo.set({rgb});')
                lines.append(f'    gltfMaterials[{i}].metallic={matrix_float(m["metallic"])}; gltfMaterials[{i}].roughness={matrix_float(m["roughness"])}; gltfMaterials[{i}].emissive.set({emissive});')
                tex=m.get('texture')
                if tex: lines.append(f'    gltfTextures[{i}]=com.astraforge.engine.graphics.ProjectTexture.load(e.projectAssetContext,{i},{tex["width"]},{tex["height"]},{tex["wrapS"]},{tex["wrapT"]},{tex["minFilter"]},{tex["magFilter"]});')
    preset_indices=sorted({o['material'] for o in objects if not (o.get('assetId') is not None and meshes[asset_indices[o['assetId']]].get('material'))})
    if preset_indices:
        lines.append('    Material[] presets=new Material[10];')
        for idx in preset_indices:
            m=prepare_project_materials()[idx]
            lines.append(f'    presets[{idx}]=Material.createByPresetIndex({idx});')
            lines.append(f'    presets[{idx}].albedo.set({",".join(map(matrix_float,m["albedo"]))}); presets[{idx}].emissive.set({",".join(map(matrix_float,m["emissive"]))});')
            for key in ('metallic','roughness','transmission','ior','clearcoat'):
                lines.append(f'    presets[{idx}].{key}={matrix_float(m[key])};')
            lines.append(f'    presets[{idx}].patternType={m["patternType"]};')
    primitive_shapes=sorted({o['shape'] for o in objects if o.get('assetId') is None})
    if primitive_shapes:
        lines.append('    com.astraforge.engine.graphics.Mesh[] primitives = new com.astraforge.engine.graphics.Mesh[6];')
        for shape in primitive_shapes:
            lines.append(f'    primitives[{shape}]=com.astraforge.engine.graphics.ProjectMeshLoader.loadPrimitive(e.projectAssetContext,{shape});')
    if has_anim or scripted: lines.append(f'    Entity[] animatedEntities = new Entity[{len(objects)}];')
    for i,o in enumerate(objects):
        matrix,visible=matrices[o['id']];values=','.join(map(matrix_float,matrix))
        has_gltf=o.get('assetId') is not None and meshes[asset_indices[o['assetId']]].get('material')
        material_expr='gltfMaterials[%d]' % asset_indices[o['assetId']] if has_gltf else 'presets[%d]' % o['material']
        lines += [f"    Entity a{i}=new Entity(e.scene.allocateId(), \"Object {i+1}\", {o['shape']}, {material_expr});",
                  f"    a{i}.setStaticProjectMatrix(new float[]{{{values}}});",
                  f"    a{i}.visible={'true' if visible and not component(o,'Camera') else 'false'}; e.scene.addEntity(a{i});"]
        if o.get('assetId') is not None:
            ai=asset_indices[o['assetId']];lines.append(f'    a{i}.projectMesh=meshes[{ai}];')
            m=meshes[ai].get('material')
            if m: lines.append(f'    a{i}.material=gltfMaterials[{ai}]; a{i}.projectGltfMaterial=true; a{i}.projectDoubleSided={"true" if m["doubleSided"] else "false"}; a{i}.projectTexture=gltfTextures[{ai}];')
        else: lines.append(f'    a{i}.projectMesh=primitives[{o["shape"]}]; a{i}.projectPrimitive=true;')
        if has_anim or scripted: lines.append(f'    animatedEntities[{i}]=a{i};')
    if has_anim or scripted:
        lines.append('    ProjectAnimation.Node[] nodes=ProjectAnimationLoader.load(e.projectAssetContext);')
        if scripted:
            physics_flags=','.join('true' if component(o,'RigidBody') else 'false' for o in objects)
            dynamic_flags=','.join('true' if i in body_indices else 'false' for i in range(len(objects)))
            lines.append('    e.setProjectScriptScene(new ProjectScriptScene(nodes,ProjectScriptLoader.load(e.projectAssetContext,nodes.length),animatedEntities,new boolean[]{%s},new boolean[]{%s}));' % (physics_flags,dynamic_flags))
        else: lines += [f"    e.installProjectAnimation(new ProjectAnimation(nodes, {'true' if native_core else 'false'}), animatedEntities);"]
    if static_types:
        entities=','.join('a'+str(i) for i in body_indices)
        statics=','.join('a'+str(i) for i,o in enumerate(objects) if (component(o,'RigidBody') or {}).get('mode')=='static')
        lines.append('    e.installProjectSpherePhysics(new ProjectSpherePhysics(new Entity[]{%s},physicsBodies(),physicsTypes(),physicsShapes(),physicsMaterials(),new Entity[]{%s}));' % (entities,statics))
    lines.append('  }')
    if static_types:
        lines.append('  private static float[] physicsBodies() {return new float[]%s;}' % array_float(body_data))
        lines.append('  private static int[] physicsTypes() {return new int[]{%s};}' % ','.join(map(str,static_types)))
        lines.append('  private static float[] physicsShapes() {return new float[]%s;}' % array_float(static_data))
        lines.append('  private static float[] physicsMaterials() {return new float[]%s;}' % array_float(static_materials))
    return '\n'.join(lines+['}',''])


def build(data, target, out, keystore=None, native_core=False, native_script=False, allow_scripts=False):
    validate(data, check_meshes=False)
    scripted=any(component(o,'Script') for o in data['objects'])
    if scripted and not allow_scripts: raise ValueError('Scripted scene requires explicit --allow-scripts consent')
    if scripted and target=='apk' and (not native_core or not native_script): raise ValueError('APK script scene requires --native-core and --native-script-core')
    if target=='apk' and any(component(o,'RigidBody') for o in data['objects']) and not native_core:
        raise ValueError('APK physics requires --native-core and Android NDK')
    meshes=prepare_project_meshes(data)
    out=Path(out).resolve(); out.parent.mkdir(parents=True, exist_ok=True)
    if target not in ('exe', 'apk'): raise ValueError('Unknown target')
    if native_core and target != 'apk': raise ValueError('--native-core is only for APK (EXE already uses C++)')
    if native_script and (target != 'apk' or not native_core): raise ValueError('--native-script-core requires APK and --native-core')
    with tempfile.TemporaryDirectory(prefix='astraforge-scene-') as tmp:
        work=Path(tmp)
        for name in ('tools','pc-benchmark','android-test-app'):
            shutil.copytree(ROOT/name,work/name,ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copytree(ROOT/'engine'/'android',work/'engine'/'android')
        shutil.copytree(ROOT/'engine'/'native',work/'engine'/'native')
        if native_script or scripted: shutil.copytree(ROOT/'engine'/'third_party'/'quickjs',work/'engine'/'third_party'/'quickjs')
        env=os.environ.copy()
        if target == 'exe':
            header=work/'scene_generated.hpp'; header.write_text(cpp_header(data, meshes),encoding='utf-8')
            env['ASTRA_PROJECT_HEADER']=str(header)
            env['ASTRA_PROJECT_SCRIPTS']='1' if scripted else '0'
            cmd=['bash',str(work/'tools'/'build_pc_exe.sh')]; built=work/'AstraForge3D-Studio-PC.exe'
        else:
            java=work/'engine/android/com/astraforge/engine/core/AstraProjectBootstrap.java'
            java.write_text(java_bootstrap(data, native_core, meshes, native_script),encoding='utf-8')
            primitives=prepare_project_primitives(data)
            has_animation=any(component(o,'TransformAnimation') for o in data['objects'])
            if meshes or primitives or has_animation or scripted:
                assets_dir=work/'android-test-app/assets/astraproject';assets_dir.mkdir(parents=True,exist_ok=True)
                if has_animation or scripted: (assets_dir/'animation.bin').write_bytes(animation_bytes(data))
                if scripted: (assets_dir/'scripts.bin').write_bytes(script_bytes(data))
                for primitive in primitives:
                    (assets_dir/f'primitive{primitive["shape"]}.bin').write_bytes(mesh_bytes(primitive))
                for i,mesh in enumerate(meshes):
                    (assets_dir/f'mesh{i}.bin').write_bytes(mesh_bytes(mesh))
                    tex=(mesh.get('material') or {}).get('texture')
                    if tex: (assets_dir/f'image{i}.bin').write_bytes(base64.b64decode(tex['uri'].split(',',1)[1],validate=True))
            env['ASTRA_NATIVE_CORE']='1' if native_core else '0'
            env['ASTRA_NATIVE_SCRIPT']='1' if native_script else '0'
            env['ASTRA_APK_WORK_DIR']=str(work/'apk-build')
            env['ASTRA_APK_OUT']=str(work/'AstraForge3D-TestApp.apk')
            env.pop('ASTRA_DEBUG_KEYSTORE',None)
            if keystore: env['ASTRA_DEBUG_KEYSTORE']=str(Path(keystore).resolve())
            cmd=['bash',str(work/'tools'/'build_apk.sh')]; built=work/'AstraForge3D-TestApp.apk'
        subprocess.run(cmd, cwd=work, env=env, check=True)
        publish_build_atomically(built,out)
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path); parser.add_argument('--target', choices=['exe','apk'],required=True)
    parser.add_argument('--out', type=Path,required=True)
    parser.add_argument('--debug-keystore',type=Path,help='Persistent DEVELOPMENT signing key (APK only). Never use for production.')
    parser.add_argument('--native-core',action='store_true',help='APK: compile shared C++ scene core with Android NDK (ANDROID_NDK_HOME)')
    parser.add_argument('--native-script-core',action='store_true',help='APK: add experimental QuickJS scripting (requires --native-core and Android NDK)')
    parser.add_argument('--allow-scripts',action='store_true',help='Explicitly allow trusted scripts in scene export (not a security sandbox)')
    args=parser.parse_args()
    if args.project.stat().st_size > MAX_PROJECT_BYTES: parser.error('Project exceeds 16 MiB')
    try:
        check_output_is_not_source(args.project,args.out)
        print('Built:',build(read_project_file(args.project),args.target,args.out,args.debug_keystore,args.native_core,args.native_script_core,args.allow_scripts))
    except (ValueError, OSError, RuntimeError, subprocess.CalledProcessError) as exc:
        parser.exit(1,f'Build failed: {exc}\n')

if __name__=='__main__': main()
