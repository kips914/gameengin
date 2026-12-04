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

echo "[1/6] Generating multi-DPI app launcher icons..."
python3 "$ROOT_DIR/tools/generate_icons.py"

echo "[2/6] Compiling & linking Android resources via aapt2..."
"$AAPT2_BIN" compile --dir "$ROOT_DIR/android-test-app/res" -o "$WORK_DIR/res.zip"
"$AAPT2_BIN" link \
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
(cd "$WORK_DIR/out" && zip -q -u unaligned.apk classes.dex)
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
