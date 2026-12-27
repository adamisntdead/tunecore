#!/usr/bin/env bash
# Run from portable/ as stage_web.sh [WASM] [DESTINATION]. Without WASM, or with an empty one, it is built first.
# DESTINATION is replaced as a whole and defaults to target/pages, which CI publishes.
set -euo pipefail
wasm=${1:-target/wasm32-unknown-unknown/release/tunecore.wasm}
out=${2:-target/pages}
if [ -z "${1:-}" ]; then
    cargo build --locked --release --lib --target wasm32-unknown-unknown
fi
if [ -e "$out" ] && [ ! -e "$out/tunecore.wasm" ]; then
    echo "$out exists and is not a staged app" >&2
    exit 1
fi
mkdir -p "$(dirname "$out")"
stage=$(mktemp -d "$(dirname "$out")/site.XXXXXXXX")
cp -R ../web/. "$stage/"
cp bindings/web/engine.mjs "$stage/"
cp ../src/tradcore/_dsp/abcjs-basic-min.js ../src/tradcore/_dsp/ABCJS-LICENSE "$stage/"
cp "$wasm" "$stage/tunecore.wasm"
touch "$stage/.nojekyll"
chmod 755 "$stage"
if [ -e "$out" ]; then mv "$out" "$stage.old"; fi
mv "$stage" "$out"
if [ -d "$stage.old" ]; then rm -r "$stage.old"; fi
