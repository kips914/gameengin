#!/usr/bin/env python3
"""Inspect configured native build prerequisites without executing or installing them.

Presence alone does not prove version compatibility, successful compilation,
Android ABI correctness, or operation on a real device.
"""
import argparse
import json
import os
from pathlib import Path
import platform
import shutil

ROOT = Path(__file__).resolve().parent.parent


def diagnose(target, *, root=ROOT, env=None, host=None, zig_python=Path('/tmp/zig-venv/bin/python')):
    if target not in ('exe', 'apk'):
        raise ValueError('Unknown target')
    env = dict(os.environ if env is None else env)
    host = platform.system() if host is None else host
    result = []

    def add(key, label, state, detail):
        result.append({'id': key, 'label': label, 'state': state, 'detail': str(detail)[:1000]})

    def executable(value):
        if not value:
            return False
        if '/' in value:
            return os.path.isfile(value) and os.access(value, os.X_OK)
        return bool(shutil.which(value, path=env.get('PATH', '')))

    def command(key, label, value):
        add(key, label, 'ok' if executable(value) else 'missing', value or 'Не задано')

    def file(key, label, value):
        add(key, label, 'ok' if Path(value).is_file() else 'missing', value)

    command('bash', 'Bash', 'bash')
    command('node', 'Node.js', 'node')
    for name in ('tools/build_scene.py', 'tools/prepare_project_materials.mjs', 'engine/web/editor/sceneProject.js', 'engine/native/scene_runtime.hpp'):
        file('resource:' + name, 'Исходник ' + name, root / name)
    if target == 'exe':
        command('objdump', 'objdump', 'objdump')
        command('grep', 'grep', 'grep')
        if env.get('ASTRA_ZIG_BIN'):
            command('zig', 'Zig (ASTRA_ZIG_BIN)', env['ASTRA_ZIG_BIN'])
        elif executable(str(zig_python)):
            add('zig', 'Zig', 'warning', f'{zig_python}: Python venv найден; наличие модуля ziglang и версия не проверены')
        elif executable('zig'):
            add('zig', 'Zig', 'ok', 'zig найден в PATH; версия не проверена')
        else:
            add('zig', 'Zig', 'warning', 'Не найден: сборщик может попытаться установить ziglang через pip из сети')
        file('pc-source', 'Исходник Windows', root / 'pc-benchmark/AstraForgePCStudio.cpp')
    else:
        for name in ('find', 'zip'):
            command(name, name, name)
        sdk = env.get('ANDROID_SDK_ROOT') or env.get('ANDROID_HOME') or '/tmp/android-sdk'
        paths = {
            'JAVA_BIN': f'{sdk}/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',
            'KEYTOOL_BIN': f'{sdk}/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/keytool',
            'AAPT2_BIN': f'{sdk}/build-tools/aapt2',
            'ZIPALIGN_BIN': f'{sdk}/build-tools/zipalign',
            'ANDROID_JAR': f'{sdk}/platforms/android-34/android.jar',
            'ECJ_JAR': f'{sdk}/ecj.jar',
            'D8_JAR': f'{sdk}/build-tools/lib/d8.jar',
            'APKSIGNER_JAR': f'{sdk}/build-tools/lib/apksigner.jar',
        }
        for key, default in paths.items():
            value=env.get(key) or default
            (command if key.endswith('_BIN') else file)(key, key, value)
        ndk=env.get('ANDROID_NDK_HOME') or env.get('ANDROID_NDK_ROOT') or ''
        host_dir={'Linux':'linux-x86_64','Darwin':'darwin-x86_64'}.get(host)
        compilers=('aarch64-linux-android24','armv7a-linux-androideabi24','x86_64-linux-android24','i686-linux-android24')
        for compiler in compilers:
            value=str(Path(ndk)/'toolchains/llvm/prebuilt'/host_dir/'bin'/(compiler+'-clang++')) if ndk and host_dir else ''
            command('ndk:'+compiler, 'NDK '+compiler, value)
        file('android-manifest', 'Манифест Android', root / 'android-test-app/AndroidManifest.xml')
        file('abi-checker', 'Проверка ELF', root / 'tools/verify_android_abi.py')
    return {'format':'AstraForgeBuildDoctor', 'version':1, 'target':target,
            'checks':result, 'missing':sum(item['state']=='missing' for item in result),
            'notice':'Проверено только наличие файлов и разрешений. Версии, компиляция и устройства не проверены.'}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target',choices=('exe','apk'),required=True)
    args=parser.parse_args()
    print(json.dumps(diagnose(args.target),ensure_ascii=False))


if __name__=='__main__':
    main()
