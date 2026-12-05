#!/usr/bin/env python3
"""Build and verify the source/documentation/demo bundle, without keys or caches."""
import os
import tempfile
import zipfile

INCLUDE_PATHS = [
    "ИНСТРУКЦИЯ.md", "README.md", "RELEASE_NOTES_v3.5.0.md", "RELEASE_NOTES_v3.5.9.md", "RELEASE_NOTES_v3.6.0.md", "RELEASE_NOTES_v3.6.1.md", "docs",
    "AstraForge3D-Studio-PC.exe", "AstraForge3D-PC-Benchmark.exe",
    "AstraForge3D-TestApp-Dev.apk", "AstraForge3D-TestApp.apk",
    "pc-benchmark", "engine", "studio", "visual-editor", "desktop-studio", "tests", "tools", "examples", "android-test-app",
]
REQUIRED_ENTRIES = [
    'ИНСТРУКЦИЯ.md', 'README.md', 'RELEASE_NOTES_v3.5.9.md', 'RELEASE_NOTES_v3.6.0.md', 'docs/native-validation.md',
    'tools/build_scene.py', 'tools/prepare_project_meshes.mjs', 'engine/native/sphere_world_query.hpp',
    'engine/third_party/quickjs/LICENSE', 'AstraForge3D-Studio-PC.exe', 'AstraForge3D-TestApp-Dev.apk',
]
SKIP_DIRS = frozenset(('__pycache__', 'bin', 'obj', 'node_modules', '.git', '.cache'))
SKIP_SUFFIXES = ('.pyc', '.DS_Store', '.class', '.keystore', '.jks', '.idsig')


def package(root: str, out_zip: str) -> int:
    """Validate and atomically replace out_zip; failure leaves the old ZIP intact."""
    root = os.path.abspath(root)
    missing = [rel for rel in INCLUDE_PATHS if not os.path.exists(os.path.join(root, rel))]
    if missing:
        raise FileNotFoundError('Missing package inputs: ' + ', '.join(missing))
    fd, temp = tempfile.mkstemp(prefix='.astraforge-package-', suffix='.zip', dir=os.path.dirname(os.path.abspath(out_zip)))
    os.close(fd)
    count = 0
    try:
        with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            for rel in INCLUDE_PATHS:
                full = os.path.join(root, rel)
                if os.path.islink(full):
                    raise ValueError('Package input must not be a symlink: ' + rel)
                if os.path.isfile(full):
                    zf.write(full, 'AstraForge3D-Engine/' + rel)
                    count += 1
                elif os.path.isdir(full):
                    for dirpath, dirnames, filenames in os.walk(full):
                        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not (rel == 'desktop-studio' and d == 'out') and not os.path.islink(os.path.join(dirpath, d)))
                        for fn in sorted(filenames):
                            if fn.endswith(SKIP_SUFFIXES) or fn.startswith('.env'):
                                continue
                            fp = os.path.join(dirpath, fn)
                            if os.path.islink(fp):
                                raise ValueError('Package must not include a symlink: ' + fp)
                            rel_path = os.path.relpath(fp, root).replace(os.sep, '/')
                            zf.write(fp, 'AstraForge3D-Engine/' + rel_path)
                            count += 1
                else:
                    raise ValueError('Package input is not a file or directory: ' + rel)
        with zipfile.ZipFile(temp, 'r') as zf:
            bad = zf.testzip()
            if bad is not None:
                raise RuntimeError('Corrupt archive entry: ' + bad)
            names = zf.namelist()
            if len(names) != len(set(names)):
                raise RuntimeError('Duplicate entries in archive')
            for rel in REQUIRED_ENTRIES:
                name = 'AstraForge3D-Engine/' + rel
                if name not in names:
                    raise RuntimeError('Missing archive entry: ' + name)
                with open(os.path.join(root, rel), 'rb') as source:
                    if zf.read(name) != source.read():
                        raise RuntimeError('Stale archive entry: ' + name)
        os.replace(temp, out_zip)
        return count
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def main() -> None:
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    out_zip = os.path.join(root, 'AstraForge3D-Engine.zip')
    count = package(root, out_zip)
    print(f'Packaged {out_zip}: {count} files, {os.path.getsize(out_zip) / 1024:.1f} KB — integrity OK!')


if __name__ == '__main__':
    main()
