#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
for t in aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios; do
  rustup target add "$t"
  cargo rustc --locked --release --lib --target "$t" --crate-type staticlib
done
mkdir -p target/apple
lipo -create target/{aarch64-apple-ios-sim,x86_64-apple-ios}/release/libtunecore.a -output target/apple/libtunecore.a
xcodebuild -create-xcframework \
  -library target/aarch64-apple-ios/release/libtunecore.a -headers include \
  -library target/apple/libtunecore.a -headers include \
  -output target/apple/CTuneCore.xcframework
xcrun --sdk iphonesimulator swiftc -typecheck -I include -target arm64-apple-ios15.0-simulator -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" bindings/ios/TuneCore.swift
