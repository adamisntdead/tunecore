#!/bin/bash
# Run only on an isolated Apple build runner with an installed iOS simulator.
set -euo pipefail
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
print(next(d["udid"] for os in sorted(devices,reverse=True) if ".iOS-" in os
           for d in devices[os] if "iPhone" in d["name"] and d["state"]=="Shutdown"))')
arch=$(uname -m)
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
slice=target/apple/CTuneCore.xcframework/ios-arm64_x86_64-simulator
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -I "$slice/Headers" \
    -target "$arch-apple-ios15.0-simulator" bindings/ios/TuneCore.swift \
    tests/main.swift "$slice/libtunecore.a" -o target/simulator-test
codesign --force --sign - target/simulator-test
xcrun simctl boot "$device"
trap 'xcrun simctl shutdown "$device"' EXIT
xcrun simctl bootstatus "$device"
xcrun simctl spawn "$device" "$PWD/target/simulator-test" "$PWD/target/fixture"
