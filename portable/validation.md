# Portable validation and release decision

**Browser preview available. Production readiness remains unverified.** The Rust library, Swift wrapper, Android JNI library and web worker are buildable. The implementation was exercised on build hosts. No physical iPhone or Android handset was available. Accuracy measurements are development regressions. Independent blind testing against Tunepal or FolkFriend has not happened.

## 0.9.1 development checks

The [preview](../docs/web.md) uses the 0.9.1 engine. API v1 is unchanged. The SDK now has Swift simulator and Android emulator exercises that run generated audio through the platform bindings. The accelerated one-hour lifecycle test processes 43,200,000 samples and 719 overlapping windows, with ten seconds of generated music every ten minutes and silence elsewhere. This checks accounting and state transitions. It does not measure continuous music, capture reliability or battery life.

| Development comparison | 0.9.0 | 0.9.1 |
|---|---:|---:|
| Wrong supported results after excluding the 15 target IDs, 15 excerpts | 1 | 0 |
| Synthetic triplets detected within 65 ms, 80 examples | 51 of 55 calls | 58 of 63 calls |
| Median absolute pulse error, 5 ms frames | 0.925 | 0.495 |
| Median SI-SDR change, automatic foreground, 15 constructed mixtures | −2.383 dB | −1.403 dB |
| Median SI-SDR change, separate guide clip | −0.385 dB | +0.308 dB |

With targets present, nine excerpts were supported and six needed review. These decisions use the optional template pack. The web preview uses retrieval and explicit review only. The comparison used known development material. The separation experiment adds two equal-level recordings together and uses an earlier passage of the desired recording as a guide. Automatic focus still degraded the median signal. Always retain the original. Synthetic ornament results cannot establish technique on a real fiddle.

Run from portable with a release library and the authorised local inputs described below. The DSP trial uses seeds 78000–78079. The paired comparison tools accept separately built libraries.

~~~sh
python -m tools.eval_dsp --first 78000 --count 80
python -m tools.eval_anchor AUDIO_DIR
python -m tools.eval_missing index.json AUDIO_DIR
python -m tools.compare OLD_LIB NEW_LIB target/library.tcd AUDIO_DIR
~~~

## Earlier 0.9.0 baseline

| Test | Result | Interpretation |
|---|---|---|
| [Generated key shifts](tests/results/shifts.csv) | 24/24 expected IDs and offsets | Two ten-second exercises per semitone from −5 through +6, 24-setting exercise catalogue. Controlled synthesis. |
| Generated two-tune set | 2 at +3, 11 at −4, AABB each, 384 timed events | Native, WebAssembly in Node and a Chromium module Worker. With the optional template pack both groups were supported. |
| [Recorded top pick](tests/results/recognition.csv) | 110/110 expected proxy IDs | Non-overlapping ten-second excerpts from 15 previously examined recordings, 55,900 settings. Correlated observations. Several clips share the same tune. |
| [Independent notes](tests/results/notes.csv) | 4,704 matched out of 6,605 predictions and 5,873 labels | Pooled precision 71.2%, recall 80.1%, F1 75.4%. Exact MIDI, greedy one-to-one onset tolerance ±50 ms, no catalogue. No duration or notation credit. |
| [Target removal](tests/results/missing.csv) | 75/75 windows still returned suggestions. One of 15 excerpts produced a supported wrong ID. | First 30 seconds from each of the 15 recordings with all 15 target IDs excluded. A title suggestion alone is very weak evidence of presence. |
| Two private development replays | A 124-second performance gave AABBCCAABBCC with a close-margin review. A longer set gave four groups including one review. | After observing fragmentation, isolated guesses were kept out of the timeline and short, divided low-margin disagreements between repeated matching IDs were bridged. These examples informed the design. |

The hardest annotated recording had 154 matches for 525 manual and 792 predicted events. The aggregate conceals a large failure on that performance. In the removal test, target 1 was absent and the system supported ID 17758, setting 34374. Its pitch-class contour has a SequenceMatcher ratio of 0.835 against setting 56399 of target 1 (autojunk disabled). This suggests a difficult near-neighbour and still counts as a strict ID error. Removing IDs cannot establish that every melodic relative was absent. Further validation must group tune families before splitting data.

The Python reference and portable engine use different retrieval pruning, tracking blocks, alignment and decision logic. The portable engine uses compact five-note interval postings, a capped candidate search, dynamic alignment and a repeat check. The independent melody tracker uses embedded network weights and a Viterbi path. Gesture rules and foreground filtering are experimental. A triplet does not establish a bow stroke. The foreground is an estimate based on harmonics and an optional anchor. There is no verified player isolation. The ABC draft does not infer a publishable score.

## Footprint and timing

Local release build with rustc 1.100.1, Linux x86-64 on a shared Xeon Platinum 8573C. The recorded queries took 520 ms median and 712 ms nearest-rank p95 for ten seconds of audio, excluding index load, transcription and alignment. The earlier less selective search took 1,451 ms median on the same development clips. Host contention varies. Phone performance is still unmeasured.

| Asset | Bytes | gzip -9 bytes |
|---|---:|---:|
| WebAssembly module, excluding JS | 441,369 | 176,305 |
| Recognition pack TCD1 | 9,082,391 | 3,060,860 |
| Optional notation and alignment pack TCS1 | 20,878,711 | 6,731,585 |

[Verified SDK build](https://github.com/adamisntdead/tunecore/actions/runs/49127813844) produced a 178,539 byte web ZIP, 760,031 byte Android ZIP with two architectures and a 5,629,493 byte iOS ZIP with simulator slices. These figures describe compressed build artifacts. Final app size requires release linking and platform packaging.

Memory use is larger than transfer size. A single Node process loading both full packs and querying the same development clip five times reached about 156 MiB peak process RSS including Node, pack buffers and the WASM heap. Search took 1.65–2.52 seconds in that spot check under concurrent load. Mobile memory, sustained CPU, thermal headroom and browser eviction still require profiling. Avoid duplicating the index per task. The engine retains the inferred path and metadata throughout a session even as consumed PCM is dropped.

## Catalogue build

The reference snapshot contains 55,900 settings. Compiling it yielded 55,048 settings with usable templates. One parse error was logged for setting 15377. This and other missing templates leave 852 settings searchable without structural verification. The packs are built separately. Check [distribution notes](../NOTICES.md) before any app distribution.

| Digest scope | SHA-256 |
|---|---|
| Frozen input | 1cac9c638169ab090d5532a211ef20a8c7cc288460d137a3e449588a3a18820c |
| Recognition | 3e562363047bbf33c520556370368d60e83eca1619959aa0dc13cb541139eb7c |
| Scores | 92284cc3fefffca9ac6b0c83ccd16262269989a342e653b6d14e44c6bdabdaab |

## Reproduce

Use the [build instructions](README.md) with the full packs and the [research input layout](../research/README.md). The optional development checks require FFmpeg, separate authorised audio and, for the notes run, external annotations. The removal run recompiles a temporary filtered snapshot. Tests never upload audio.

~~~sh
cargo build --release --locked
python tools/eval_rank.py target/library.tcd AUDIO_DIR > target/recognition.csv
python -m tools.eval_notes AUDIO_DIR ANNOTATIONS_DIR > target/notes.csv
python -m tools.eval_missing index.json AUDIO_DIR > target/missing.csv
~~~

CI exercises the native ABI against the reference fixture with different stream chunk sizes, non-native sampling, catalogue rejection, transcription independence, MIDI export, ABC, archive lookup, foreground filtering, repeated bars, error handling, library edits and pitch preservation on a sine wave. Host macOS runs a Swift smoke test and type-checks against the simulator SDK. Linux runs a JVM/JNI smoke test and cross-links the Android libraries. Web coverage includes raw WASM and a Chromium module worker. Host tests do not validate device audio capture or real-time scheduling.

## Proposed release gates

1. Confirm catalogue, model and code distribution rights. Provision approved packs and rollback metadata. Do not ship the generated exercise pack as the real database.
2. On representative iOS and Android phones, mobile Safari and Chromium, profile a one-hour foreground recording and a large file import. Require zero missing samples on uninterrupted capture, stable queue depth, bounded memory, no thermal termination, and recovery after an interruption. Measure p50 and p95 suggestion latency after the ten-second window. Target p95 below one second on the agreed phone set. Treat this as an unmet target until measured.
3. Before any auto-confirmation, pre-register precision and coverage criteria with musicians and evaluate unseen sessions, atypical keys, unrelated audio, absent families and multi-instrument excerpts. Score false supported titles per hour, manual correction burden, transition boundaries and note accuracy. Keep explicit confirmation enabled.
4. Adjudicate ornaments and separation with player-labelled examples and stems. Keep those functions experimental until separately validated. Complete the [client acceptance checklist](../docs/product.md) on each platform.
