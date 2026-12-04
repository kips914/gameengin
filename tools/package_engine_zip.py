#!/usr/bin/env python3
"""
Packages AstraForge 3D Mobile Engine SDK + Tools + Studio + Examples + ИНСТРУКЦИЯ.md
into a clean, verified archive: AstraForge3D-Engine.zip
"""
import os
import zipfile

INCLUDE_PATHS = [
    "ИНСТРУКЦИЯ.md",
    "README.md",
    "RELEASE_NOTES_v3.5.0.md",
    "AstraForge3D-Studio-PC.exe",
    "AstraForge3D-PC-Benchmark.exe",
    "AstraForge3D-TestApp-Dev.apk",
    "AstraForge3D-TestApp.apk",
    "pc-benchmark",
    "engine",
    "studio",
    "visual-editor",
    "tests",
    "tools/package_engine_zip.py",
    "tools/build_scene.py",
    "tools/editor_server.py",
    "examples",
    "tools/build_apk.sh",
    "tools/build_pc_exe.sh",
    "tools/generate_icons.py",
    "tools/server.py",
    "android-test-app",
]


def main() -> None:
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    out_zip = os.path.join(root, "AstraForge3D-Engine.zip")

    file_count = 0
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in INCLUDE_PATHS:
            full = os.path.join(root, rel)
            if os.path.isfile(full):
                arcname = os.path.join("AstraForge3D-Engine", rel)
                zf.write(full, arcname)
                file_count += 1
            elif os.path.isdir(full):
                for dirpath, dirnames, filenames in os.walk(full):
                    dirnames[:] = [d for d in dirnames if d not in ("__pycache__", "bin", "obj")]
                    for fn in sorted(filenames):
                        if fn.endswith((".pyc", ".DS_Store", ".class")):
                            continue
                        fp = os.path.join(dirpath, fn)
                        sub_rel = os.path.relpath(fp, root)
                        arcname = os.path.join("AstraForge3D-Engine", sub_rel)
                        zf.write(fp, arcname)
                        file_count += 1

    # Verify archive integrity
    with zipfile.ZipFile(out_zip, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"Corrupt entry in zip: {bad}")
        names = zf.namelist()
        assert "AstraForge3D-Engine/ИНСТРУКЦИЯ.md" in names, "Missing ИНСТРУКЦИЯ.md in zip!"

    size_kb = os.path.getsize(out_zip) / 1024.0
    print(f"Packaged {out_zip}: {file_count} files, {size_kb:.1f} KB — integrity OK!")


if __name__ == "__main__":
    main()
