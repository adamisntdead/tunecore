#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
tool="${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin"
for arch in arm64-v8a x86_64; do
  t=aarch64-linux-android
  if [ "$arch" = x86_64 ]; then t=x86_64-linux-android; fi
  rustup target add "$t"
  cargo rustc --release --locked --lib --target "$t" --crate-type staticlib
  dest=target/android/jniLibs/$arch
  mkdir -p "$dest"
  "$tool/${t}26-clang" -shared -fPIC -O3 -Wl,--gc-sections,--exclude-libs,ALL,-z,max-page-size=16384,--no-undefined -Iinclude bindings/android/bridge.c "target/$t/release/libtunecore.a" -ldl -llog -lm -o "$dest/libtunecore_jni.so"
  "$tool/llvm-strip" "$dest/libtunecore_jni.so"
done
javac -d target/android/classes bindings/android/TuneCore.java
