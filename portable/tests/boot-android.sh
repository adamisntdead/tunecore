#!/bin/bash
# Provision a throwaway virtual device on a GitHub-hosted Linux runner.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
image='system-images;android-34;default;x86_64'
sdkmanager --install emulator "$image" >/dev/null
echo no | avdmanager create avd --name tc-test --package "$image"
if [ ! -w /dev/kvm ]; then sudo apt-get -qq install -y acl; sudo setfacl -m "u:$USER:rw" /dev/kvm; fi
emulator -avd tc-test -no-snapshot -no-boot-anim -no-window -no-audio -gpu swiftshader_indirect -cores 2 >target/emulator.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..120}; do
    if ! kill -0 "$pid"; then tail -50 target/emulator.log; exit 1; fi
    if adb -e shell getprop sys.boot_completed 2>/dev/null | grep -q 1; then
        bash tests/emulator.sh
        exit 0
    fi
    sleep 2
done
tail -50 target/emulator.log
exit 1
