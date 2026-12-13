#!/usr/bin/env bash
# Compiles and exercises the Android module without downloading a Gradle plugin.
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
test -n "$sdk" || { echo "Set ANDROID_HOME to a local SDK with platform 35 and build-tools 35.0.0."; exit 1; }
tools="$sdk/build-tools/35.0.0"
jar_path="$sdk/platforms/android-35/android.jar"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$out"/{gen,classes,dex,test}
"$tools/aapt2" compile --dir src/main/res -o "$out/resources.zip"
sed 's/<manifest xmlns:android=/<manifest package="com.goddessdawnie.beehivewidget" xmlns:android=/' src/main/AndroidManifest.xml > "$out/AndroidManifest.xml"
"$tools/aapt2" link -I "$jar_path" --manifest "$out/AndroidManifest.xml" --java "$out/gen" \
    --min-sdk-version 26 --target-sdk-version 35 "$out/resources.zip" -o "$out/resources.apk"
mapfile -t sources < <(find src/main/java "$out/gen" -name '*.java')
javac --release 17 -cp "$jar_path" -d "$out/classes" "${sources[@]}"
jar cf "$out/classes.jar" -C "$out/classes" .
"$tools/d8" --release --min-api 26 --lib "$jar_path" --output "$out/dex" "$out/classes.jar"
test -s "$out/dex/classes.dex"
javac -d "$out/test" src/main/java/com/goddessdawnie/beehivewidget/{TaskSelection,WidgetDisplay}.java tests/SelectionCheck.java
java -cp "$out/test" com.goddessdawnie.beehivewidget.SelectionCheck
echo "Android resources linked, app classes compiled, and DEX generated."
