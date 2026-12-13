#!/usr/bin/env bash
# Run from portable/. Optionally supply a prebuilt tunecore.wasm from this revision.
set -euo pipefail
if [ "$#" -eq 0 ]; then
    cargo build --locked --release --lib --target wasm32-unknown-unknown
fi
wasm=${1:-target/wasm32-unknown-unknown/release/tunecore.wasm}
mkdir -p target
stage=$(mktemp -d target/site.XXXXXXXX)
cp -R ../web/. "$stage/"
cp bindings/web/engine.mjs "$stage/"
cp "$wasm" "$stage/tunecore.wasm"
touch "$stage/.nojekyll"
if [ -e target/pages ]; then mv target/pages "$stage.old"; fi
mv "$stage" target/pages
if [ -d "$stage.old" ]; then rm -r "$stage.old"; fi
