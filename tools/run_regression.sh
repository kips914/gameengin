#!/usr/bin/env bash
# Host regression only; platform/device and browser checks are separate.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
for tool in node python3 cc g++; do
  if ! command -v "$tool" >/dev/null 2>&1; then echo "Missing required tool: $tool" >&2; exit 1; fi
done
SDK="${ANDROID_SDK_ROOT:-/tmp/android-sdk}"
JAVA="${JAVA_BIN:-$SDK/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java}"
ECJ="${ECJ_JAR:-$SDK/ecj.jar}"
ANDROID="${ANDROID_JAR:-$SDK/platforms/android-34/android.jar}"
JNI="${JNI_INCLUDE_DIR:-$SDK/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include}"
export JAVA_BIN="$JAVA" ECJ_JAR="$ECJ" ANDROID_JAR="$ANDROID" JNI_INCLUDE_DIR="$JNI"
if [[ ! -x "$JAVA" || ! -f "$ECJ" || ! -f "$ANDROID" || ! -f "$JNI/jni.h" || ! -f "$JNI/linux/jni_md.h" ]]; then
  if [[ "${ASTRA_REQUIRE_HOST_JNI:-0}" == 1 ]]; then
    echo 'Host JNI prerequisites missing; configure JAVA_BIN, ECJ_JAR, ANDROID_JAR, JNI_INCLUDE_DIR.' >&2; exit 1
  fi
  echo 'WARNING: JDK/SDK or JNI headers missing; several Java/JNI tests may skip.' >&2
fi
shopt -s nullglob
tests=(tests/*.test.mjs tests/*.test.cjs)
if (( ${#tests[@]} == 0 )); then echo 'No JavaScript tests found' >&2; exit 1; fi
for test in "${tests[@]}"; do echo "=== $test"; node "$test"; done
python3 -m unittest discover -s tests -p 'test_*.py' -v
printf '\nHost regression finished. Inspect skips above; NDK, device, Windows and browser execution are separate.\n'
