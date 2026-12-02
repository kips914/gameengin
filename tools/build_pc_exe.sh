#!/usr/bin/env bash
# Reproducible Windows 64-bit Standalone PC Benchmark Builder (AstraForge3D-PC-Benchmark.exe)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -x "/tmp/zig-venv/bin/python" ]; then
  ZIG_CMD=("/tmp/zig-venv/bin/python" "-m" "ziglang")
elif command -v zig >/dev/null 2>&1; then
  ZIG_CMD=("zig")
else
  echo "[0/4] Bootstrapping ziglang cross-compiler in /tmp/zig-venv..."
  python3 -m venv /tmp/zig-venv
  /tmp/zig-venv/bin/pip install --quiet ziglang==0.13.0.post1
  ZIG_CMD=("/tmp/zig-venv/bin/python" "-m" "ziglang")
fi

echo "[1/4] Generating multi-DPI Windows application icon (pc-benchmark/astraforge.ico)..."
python3 "$ROOT_DIR/pc-benchmark/generate_icon.py"

echo "[2/4] Compiling Windows resource manifest & version metadata (.rc -> .res)..."
WORK_RES="/tmp/astraforge-pc-bench.res"
(
  cd "$ROOT_DIR/pc-benchmark"
  "${ZIG_CMD[@]}" rc -- astraforge.rc "$WORK_RES"
)

echo "[3/4] Cross-compiling standalone 64-bit Windows OpenGL 3.3 Benchmark (AstraForge3D-PC-Benchmark.exe)..."
OUT_EXE="$ROOT_DIR/AstraForge3D-PC-Benchmark.exe"
"${ZIG_CMD[@]}" c++ -target x86_64-windows-gnu -std=c++17 -O3 -s -fno-exceptions -fno-rtti \
  "$ROOT_DIR/pc-benchmark/AstraForgeBenchmark.cpp" "$WORK_RES" \
  -o "$OUT_EXE" \
  -Wl,--subsystem,windows -lopengl32 -lgdi32 -luser32 -lwinmm
rm -f "$ROOT_DIR/AstraForgeBenchmark.lib" "$ROOT_DIR/AstraForge3D-PC-Benchmark.lib" "$WORK_RES"

echo "[4/4] Verifying PE32+ x86_64 header, discrete GPU exports & zero non-OS DLL dependencies..."
objdump -f "$OUT_EXE"
objdump -p "$OUT_EXE" | grep -E "DLL Name:|NvOptimusEnablement|AmdPowerXpressRequestHighPerformance"
ls -lh "$OUT_EXE"
echo "SUCCESS: Built $OUT_EXE"
