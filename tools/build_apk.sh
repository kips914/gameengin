#!/usr/bin/env bash
# Reproducible Android APK Build Script for AstraForge 3D Mobile Engine Test App
# Supports either standard Android SDK environment ($ANDROID_HOME) or /tmp/android-sdk.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/tmp/android-sdk}}"
JAVA_BIN="${JAVA_BIN:-$SDK_ROOT/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java}"
KEYTOOL_BIN="${KEYTOOL_BIN:-$SDK_ROOT/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/keytool}"
AAPT2_BIN="${AAPT2_BIN:-$SDK_ROOT/build-tools/aapt2}"
ZIPALIGN_BIN="${ZIPALIGN_BIN:-$SDK_ROOT/build-tools/zipalign}"
ANDROID_JAR="${ANDROID_JAR:-$SDK_ROOT/platforms/android-34/android.jar}"
ECJ_JAR="${ECJ_JAR:-$SDK_ROOT/ecj.jar}"
D8_JAR="${D8_JAR:-$SDK_ROOT/build-tools/lib/d8.jar}"
APKSIGNER_JAR="${APKSIGNER_JAR:-$SDK_ROOT/build-tools/lib/apksigner.jar}"

WORK_PARENT="${ASTRA_APK_WORK_DIR:-${TMPDIR:-/tmp}}"
mkdir -p "$WORK_PARENT"
WORK_DIR="$(mktemp -d "$WORK_PARENT/astraforge-apk-XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT
mkdir -p "$WORK_DIR/gen" "$WORK_DIR/classes" "$WORK_DIR/out"

# QuickJS scene scripting is an explicit opt-in on top of the shared core.
if [ "${ASTRA_NATIVE_SCRIPT:-0}" = "1" ] && [ "${ASTRA_NATIVE_CORE:-0}" != "1" ]; then
    echo "Native scripting requires ASTRA_NATIVE_CORE=1 and a real Android NDK." >&2; exit 1
fi

# Optional shared scene core: all four supported ABIs, compiled with a real NDK.
# The ordinary Java-only demo remains buildable without an NDK.
if [ "${ASTRA_NATIVE_CORE:-0}" = "1" ]; then
    NDK_ROOT="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}"
    case "$(uname -s)" in
        Linux) NDK_HOST=linux-x86_64 ;;
        Darwin) NDK_HOST=darwin-x86_64 ;;
        *) echo "Android NDK host is unsupported; build on Linux/WSL or macOS." >&2; exit 1 ;;
    esac
    NDK_BIN="$NDK_ROOT/toolchains/llvm/prebuilt/$NDK_HOST/bin"
    if [ -z "$NDK_ROOT" ] || [ ! -x "$NDK_BIN/aarch64-linux-android24-clang++" ]; then
        echo "Native scene core requires Android NDK: set ANDROID_NDK_HOME or ANDROID_NDK_ROOT." >&2
        exit 1
    fi
    echo "[native] Building shared animation, ray query, sphere dynamics and vehicle core for Android ABIs..."
    for pair in "arm64-v8a:aarch64-linux-android24" "armeabi-v7a:armv7a-linux-androideabi24" "x86_64:x86_64-linux-android24" "x86:i686-linux-android24"; do
        abi="${pair%%:*}"; target="${pair#*:}"; compiler="$NDK_BIN/$target-clang++"
        if [ ! -x "$compiler" ]; then echo "Missing NDK compiler: $compiler" >&2; exit 1; fi
        mkdir -p "$WORK_DIR/out/lib/$abi"
        SCRIPT_OBJECTS=() SCRIPT_SOURCES=()
        if [ "${ASTRA_NATIVE_SCRIPT:-0}" = "1" ]; then
            Q="$ROOT_DIR/engine/third_party/quickjs"
            if [ ! -f "$Q/quickjs.c" ]; then echo "QuickJS sources are missing: $Q" >&2; exit 1; fi
            mkdir -p "$WORK_DIR/quickjs/$abi"
            for src in quickjs dtoa cutils libregexp libunicode; do
                object="$WORK_DIR/quickjs/$abi/$src.o"
                "$compiler" -x c -std=gnu11 -O2 -fPIC -D_GNU_SOURCE -DASTRA_QUICKJS_NO_ATOMICS '-DCONFIG_VERSION="2026-06-04"' -I"$Q" -c "$Q/$src.c" -o "$object"
                SCRIPT_OBJECTS+=("$object")
            done
            SCRIPT_SOURCES=("$ROOT_DIR/engine/native/android_scene_runtime_jni.cpp")
        fi
        # 16 KiB-compatible PT_LOAD alignment also remains valid on 4 KiB devices.
        "$compiler" -std=c++17 -O2 -fPIC -shared -static-libstdc++ -Wl,--no-undefined -Wl,-z,max-page-size=16384 \
            "$ROOT_DIR/engine/native/android_animation_jni.cpp" "$ROOT_DIR/engine/native/android_physics_jni.cpp" "$ROOT_DIR/engine/native/android_vehicle_jni.cpp" "$ROOT_DIR/engine/native/android_sphere_world_jni.cpp" \
            "${SCRIPT_SOURCES[@]}" "${SCRIPT_OBJECTS[@]}" -lm -o "$WORK_DIR/out/lib/$abi/libastracore.so"
    done
fi

echo "[1/6] Generating multi-DPI app launcher icons..."
python3 "$ROOT_DIR/tools/generate_icons.py"

echo "[2/6] Compiling & linking Android resources via aapt2..."
"$AAPT2_BIN" compile --dir "$ROOT_DIR/android-test-app/res" -o "$WORK_DIR/res.zip"
ASSET_ARGS=()
if [ -d "$ROOT_DIR/android-test-app/assets" ]; then ASSET_ARGS=(-A "$ROOT_DIR/android-test-app/assets"); fi
"$AAPT2_BIN" link "${ASSET_ARGS[@]}" \
    -o "$WORK_DIR/out/unaligned.apk" \
    -I "$ANDROID_JAR" \
    --manifest "$ROOT_DIR/android-test-app/AndroidManifest.xml" \
    --java "$WORK_DIR/gen" \
    "$WORK_DIR/res.zip"

echo "[3/6] Compiling AstraForge 3D Engine & TestApp Java sources..."
find "$ROOT_DIR/engine/android" "$ROOT_DIR/android-test-app/src" "$WORK_DIR/gen" -name "*.java" > "$WORK_DIR/sources.txt"
"$JAVA_BIN" -jar "$ECJ_JAR" -1.6 -nowarn -encoding UTF-8 \
    -bootclasspath "$ANDROID_JAR" \
    -d "$WORK_DIR/classes" \
    @"$WORK_DIR/sources.txt"

echo "[4/6] Dexing bytecode with D8 (minSdkVersion 24)..."
find "$WORK_DIR/classes" -name "*.class" > "$WORK_DIR/classes.txt"
"$JAVA_BIN" -cp "$D8_JAR" com.android.tools.r8.D8 \
    --min-api 24 \
    --lib "$ANDROID_JAR" \
    --output "$WORK_DIR/out" \
    @"$WORK_DIR/classes.txt"

echo "[5/6] Packaging classes.dex & running 4-byte zipalign..."
if [ "${ASTRA_NATIVE_CORE:-0}" = "1" ]; then
    (cd "$WORK_DIR/out" && zip -q -u unaligned.apk classes.dex lib/*/libastracore.so)
else
    (cd "$WORK_DIR/out" && zip -q -u unaligned.apk classes.dex)
fi
"$ZIPALIGN_BIN" -f -p 4 "$WORK_DIR/out/unaligned.apk" "$WORK_DIR/out/aligned.apk"

echo "[6/6] Signing APK (Scheme v1 + v2 + v3) & verifying..."
KEYSTORE="${ASTRA_DEBUG_KEYSTORE:-$WORK_DIR/release.keystore}"
if [ ! -f "$KEYSTORE" ]; then
"$KEYTOOL_BIN" -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass astraforge123 \
    -keypass astraforge123 \
    -alias astraforge \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=AstraForge 3D Mobile Engine, OU=Graphics, O=AstraForge, L=Warsaw, S=Mazovia, C=PL" >/dev/null 2>&1
fi

OUT_APK="${ASTRA_APK_OUT:-$ROOT_DIR/AstraForge3D-TestApp.apk}"
"$JAVA_BIN" --enable-native-access=ALL-UNNAMED -jar "$APKSIGNER_JAR" sign \
    --ks "$KEYSTORE" \
    --ks-pass pass:astraforge123 \
    --key-pass pass:astraforge123 \
    --ks-key-alias astraforge \
    --min-sdk-version 18 \
    --v1-signing-enabled true \
    --v2-signing-enabled true \
    --v3-signing-enabled true \
    --v4-signing-enabled false \
    --out "$OUT_APK" \
    "$WORK_DIR/out/aligned.apk"

"$JAVA_BIN" --enable-native-access=ALL-UNNAMED -jar "$APKSIGNER_JAR" verify --verbose "$OUT_APK"
"$AAPT2_BIN" dump badging "$OUT_APK"
ls -lh "$OUT_APK"
echo "SUCCESS: Built $OUT_APK"
