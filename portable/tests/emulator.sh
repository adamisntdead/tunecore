#!/bin/bash
# Runs against the isolated x86_64 test emulator provisioned by CI.
set -euo pipefail
tools=$(find "$ANDROID_HOME/build-tools" -type f -name d8 | sort -V | tail -1)
mkdir -p target/dex
javac --release 8 -d target/dex bindings/android/TuneCore.java tests/Smoke.java
"$tools" --min-api 26 --output target/dex target/dex/{Smoke,org/tunecore/TuneCore}.class
dest=/data/local/tmp/tunecore
adb -e shell mkdir -p "$dest"
adb -e push target/dex/classes.dex target/android/jniLibs/x86_64/libtunecore_jni.so target/fixture/{index.tcd,index.tcs,set.raw} "$dest/"
adb -e shell chmod 444 "$dest/classes.dex"
adb -e shell "CLASSPATH=$dest/classes.dex app_process -Djava.library.path=$dest:/system/lib64 /system/bin Smoke $dest"
