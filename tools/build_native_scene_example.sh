#!/usr/bin/env bash
# Host-only portable C++ scene + QuickJS example, not an editor scene export.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ "$#" -ne 1 ]; then echo "Usage: $0 <output-path>" >&2; exit 2; fi
OUT="$1"; CC="${CC:-cc}"; CXX="${CXX:-c++}"; Q="$ROOT/engine/third_party/quickjs"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/astra-scene-XXXXXX")"; trap 'rm -rf "$WORK"' EXIT
for src in quickjs dtoa cutils libregexp libunicode; do
    "$CC" -std=gnu11 -O1 -D_GNU_SOURCE -DASTRA_QUICKJS_NO_ATOMICS '-DCONFIG_VERSION="2026-06-04"' -I"$Q" -c "$Q/$src.c" -o "$WORK/$src.o"
done
"$CXX" -std=c++17 -O2 "$ROOT/engine/cpp/examples/native_scene_runtime.cpp" "$WORK"/*.o -lm -o "$OUT"
echo "Built host scene example: $OUT"
