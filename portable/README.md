# TuneCore 0.9.1 · app integration kit

Start with the [product specification](../docs/product.md), [wire contract](protocol.md) and [validation report](validation.md). This is an offline Rust library with a small C interface, native wrappers and a module worker for the web. It has no network calls or server credentials. The Python research SDK is a separate implementation.

## Get a running build

Open [portable builds on GitHub Actions](https://github.com/adamisntdead/tunecore/actions/workflows/portable.yml?query=branch%3Adelivery). Select the same successful commit for all teams. Download the platform archive and generated-exercises. Assets are temporary Actions artifacts. The source and workflow rebuild them after expiry.

The fixture includes 24 generated exercises in a search pack and a score pack, a two-tune set in WAV and float PCM, a shorter query WAV, a single exercise, the source catalogue and a complete example analysis. It contains no personal audio. Load index.tcd first and index.tcs second, then stream set.raw at 12000 Hz. Expect IDs 2 and 11 with shifts +3 and −4, two AABB sequences, and 384 events. The results are in analysis.json. Use the generated data only for testing.

### iOS

Add CTuneCore.xcframework as a linked static library in Xcode. Include TuneCore.swift in the app target. Keep the module name CTuneCore. Slices cover arm64 device, arm64 simulator and x86_64 simulator. Rebuild on macOS with Xcode, Rust and bash bindings/ios/build.sh from this directory. The wrapper is checked for an iOS 15 simulator target. Call from one serial queue. Copy or convert input on a separate capture path. The following example accepts a short block, then repeats push for all remaining blocks before finish.

~~~swift
let engine = TuneCore()
_ = try engine.call("load", payload: catalogueData)
_ = try engine.call("scores", payload: scoresData)
_ = try engine.call("start", parameters: ["rate": sampleRate])
for block in monoBlocks { _ = try engine.push(block) }
let response = try engine.call("finish")
let envelope = try JSONSerialization.jsonObject(with: response) as! [String: Any]
let analysis = envelope["result"]
~~~

Handle Failure.engine(Data) as a JSON error envelope and Failure.input as a local transport error. Release the instance on its owner queue. Use AVAudioEngine or a file reader to deliver contiguous mono floats.

### Android

Copy jniLibs into the app module's src/main directory and TuneCore.java to src/main/java/org/tunecore. Include the following R8 rule in release builds. The bridge uses the Java class and method names directly.

~~~text
-keep class org.tunecore.TuneCore { *; }
~~~

Includes arm64-v8a and x86_64 built against API 26. Rebuild on Linux with Rust, a JDK and ANDROID_NDK_HOME via bash bindings/android/build.sh. Use AudioRecord or a decoder and a single background dispatcher. A Kotlin call sequence follows.

~~~kotlin
org.tunecore.TuneCore().use { core ->
    core.call("""{"op":"load"}""", catalogueBytes)
    core.call("""{"op":"scores"}""", scoreBytes)
    core.call("""{"op":"start","rate":$sampleRate}""", null)
    for (block in monoBlocks) core.push(block)
    val raw = core.call("""{"op":"finish"}""", null)
    val result = org.json.JSONObject(String(raw, Charsets.UTF_8)).getJSONObject("result")
}
~~~

Engine errors surface as IllegalArgumentException containing the error JSON. The Java class serializes access. Close when finished. Do not mix two sessions on one instance.

### Web

Serve worker.mjs, engine.mjs and tunecore.wasm together. Cache locally for offline use. The worker accepts {id, request, payload}, including a worker-only init operation with WASM bytes and a close operation. Use unique IDs, await replies, and transfer owned buffers. A transferred buffer is detached from the sender. Keep a separate copy for playback or disk. Run the microphone path in an AudioWorklet and send queued blocks to the worker. Do not run DSP on the UI or capture thread.

~~~js
const worker = new Worker(new URL('./worker.mjs', import.meta.url), {type:'module'});
const waiting = new Map();
let serial = 0;
worker.onmessage = ({data:{id, result, error}}) => {
  const pair = waiting.get(id);
  if (!pair) return;
  waiting.delete(id);
  error ? pair.reject(new Error(error)) : pair.resolve(result);
};
worker.onerror = event => {
  for (const pair of waiting.values()) pair.reject(new Error(event.message));
  waiting.clear();
};
function call(request, payload) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    waiting.set(id, {resolve, reject});
    worker.postMessage({id, request, payload}, payload ? [payload] : []);
  });
}
await call({op:'init'}, wasmBuffer);
await call({op:'load'}, catalogueBuffer);
await call({op:'scores'}, scoreBuffer);
await call({op:'start', rate:sampleRate});
for await (const floats of monoBlocks) await call({op:'push'}, floats.slice().buffer);
const analysis = await call({op:'finish'});
await call({op:'close'});
worker.terminate();
~~~

Use a timeout and terminate the worker after a fatal trap. The worker unwraps JSON. Binary outputs arrive as Uint8Array. See [the complete browser test](tests/browser.py) and [Node integration](tests/wasm.mjs).

## Build and test from source

From portable/ use an up-to-date stable Rust toolchain, Node 22+, Python 3.12 and a fresh virtual environment. Linux commands below use the included ctypes bridge and a new fixture path. Application runtime needs none of these developer tools.

~~~sh
python -m pip install numpy scipy playwright jsonschema
python -m playwright install chromium --only-shell
rustup target add wasm32-unknown-unknown
cargo fmt --check
cargo test --locked
cargo build --locked --release
python -m tests.smoke target/fixture
python -m tests.contracts target/fixture/analysis.json
cargo build --locked --release --lib --target wasm32-unknown-unknown
node tests/wasm.mjs target/fixture
python tests/browser.py target/fixture
node --test tests/web_catalogue.test.mjs tests/web_corrections.test.mjs tests/web_evidence.test.mjs
bash tools/stage_web.sh target/wasm32-unknown-unknown/release/tunecore.wasm
python tests/site.py
python -m tools.eval_shifts target/fixture/index.tcd
~~~

## Production assets

Build the two packs once from an approved snapshot on a trusted build machine. The optional helper below verifies the historical source SHA-256. It fetches the snapshot only if the local index.json does not exist. See [provenance](../NOTICES.md) before distribution. The full packs are intentionally excluded from the repo and artifacts.

~~~sh
python ../tools/catalogue.py index.json
python tools/compile.py index.json target/library.tcd --scores target/library.tcs
~~~

The three frozen model arrays are embedded. Pass --models to the compiler to regenerate from the research NPZ files. No runtime Node, Python, FFmpeg or ML framework is needed. The catalogue compiler reads trusted input. Use a staged, authenticated asset manifest distributed alongside the app, verify the SHA-256 of each decompressed pack, then load both from one snapshot. A CRC catches corruption. It cannot authenticate an update. Activate a new version atomically when idle and keep a rollback copy. Never replace a live engine's catalogue mid-recording. Store the source digest with every result.

The host owns microphones, media decoding, downmixing to mono if needed, playback, permissions and durable local storage. The library converts mono stream sample rates internally. Use [the operations guide](protocol.md) for all time and state conventions. Benchmark on representative phones before setting memory and concurrency budgets.
