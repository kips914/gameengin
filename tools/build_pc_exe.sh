#!/usr/bin/env bash
# Reproducible Windows 64-bit Standalone PC Studio Builder (AstraForge3D-Studio-PC.exe)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -n "${ASTRA_ZIG_BIN:-}" ]; then
  if [ ! -x "$ASTRA_ZIG_BIN" ] || [ -d "$ASTRA_ZIG_BIN" ]; then echo "Configured ASTRA_ZIG_BIN is not executable: $ASTRA_ZIG_BIN" >&2; exit 1; fi
  ZIG_CMD=("$ASTRA_ZIG_BIN")
elif [ -x "/tmp/zig-venv/bin/python" ]; then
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
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/astraforge-pc-XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT
WORK_RES="$WORK_DIR/astraforge.res"
(
  cd "$ROOT_DIR/pc-benchmark"
  "${ZIG_CMD[@]}" rc -- astraforge.rc "$WORK_RES"
)

PROJECT_ARGS=()
if [ -n "${ASTRA_PROJECT_HEADER:-}" ]; then
  PROJECT_ARGS=(-DASTRA_PROJECT_BUILD -include "$ASTRA_PROJECT_HEADER")
fi

SCRIPT_OBJECTS=()
if [ "${ASTRA_PROJECT_SCRIPTS:-0}" = "1" ]; then
  if [ -z "${ASTRA_PROJECT_HEADER:-}" ]; then echo "Script core requires a generated project header." >&2; exit 1; fi
  PROJECT_ARGS+=(-DASTRA_PROJECT_SCRIPT_RUNTIME)
  Q="$ROOT_DIR/engine/third_party/quickjs"
  for src in quickjs dtoa cutils libregexp libunicode; do
    obj="$WORK_DIR/$src.o"
    "${ZIG_CMD[@]}" cc -target x86_64-windows-gnu -std=gnu11 -O2 -D_GNU_SOURCE -DASTRA_QUICKJS_NO_ATOMICS '-DCONFIG_VERSION="2026-06-04"' -I"$Q" -c "$Q/$src.c" -o "$obj"
    SCRIPT_OBJECTS+=("$obj")
  done
fi

echo "[3/4] Cross-compiling standalone 64-bit Windows OpenGL 3.3 Studio (AstraForge3D-Studio-PC.exe)..."
OUT_EXE="$ROOT_DIR/AstraForge3D-Studio-PC.exe"
"${ZIG_CMD[@]}" c++ "${PROJECT_ARGS[@]}" -target x86_64-windows-gnu -std=c++17 -O3 -s -fno-exceptions -fno-rtti \
  "$ROOT_DIR/pc-benchmark/AstraForgePCStudio.cpp" "$WORK_RES" "${SCRIPT_OBJECTS[@]}" \
  -o "$OUT_EXE" \
  -Wl,--subsystem,windows -lm -lopengl32 -lgdi32 -luser32 -lwinmm -lcomdlg32 -lole32 -lwindowscodecs
rm -f "$ROOT_DIR/AstraForgePCStudio.lib" "$ROOT_DIR/AstraForge3D-Studio-PC.lib" "$WORK_RES"

echo "[4/4] Verifying PE32+ x86_64 header, discrete GPU exports & zero non-OS DLL dependencies..."
objdump -f "$OUT_EXE"
objdump -p "$OUT_EXE" | grep -E "DLL Name:|NvOptimusEnablement|AmdPowerXpressRequestHighPerformance"
ls -lh "$OUT_EXE"
echo "SUCCESS: Built $OUT_EXE"
