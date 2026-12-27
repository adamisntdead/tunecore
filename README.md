# TuneCore · Irish tune finder

[Open TuneCore](https://adamisntdead.github.io/tunecore/) · [Browser source](web/) · [Build and test the site](docs/web.md)

Try a synthesised sample immediately. Identify ranks the likeliest tunes with their sheet music in the key you played, after you install the optional catalogue once. Transcribe writes out any melody in an ABC editor and needs no catalogue. Either can record for up to an hour. Recordings, analysis and saved sessions stay in this browser.

## Offline engine

**Start here for iOS, Android and web.** The [product brief and acceptance tests](docs/product.md), [platform setup](portable/README.md), [API guide](portable/protocol.md), [validation results and open risks](portable/validation.md) and [implementation plan](docs/implementation-plan.md) cover the portable Rust engine. Get matching SDKs and generated test data from [portable builds](https://github.com/adamisntdead/tunecore/actions/workflows/portable.yml?query=branch%3Adelivery).

The following section documents the original research package. It remains available for batch analysis and comparisons. Its JSON schema, decision thresholds and signal processing differ from the portable implementation.

## TradCore 0.8.0 research SDK

A local research SDK for identifying, transcribing and comparing performances of Irish traditional music. Start with the generated set below. No account, external recordings or catalogue download is needed for that demonstration.

**Python SDK status** — ready for integration with a Linux batch worker. A phone client can consume the JSON today. For on-device inference use the portable SDK. Robust performer separation and blind validation remain research work.

## First run

Tested with Python 3.12, NumPy 2.3.5, SciPy 1.17.0, Node 24, FFmpeg and GNU C++17 on x86-64 Linux. Use a standard Python installation with development headers. Node 18+ parses reference ABC for full catalogue analysis. FFmpeg decodes files. Neither is used by audio-only PCM analysis. Build tools are used at install time.

~~~sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install '.[test]'
export OPENBLAS_NUM_THREADS=1
python -m unittest discover -s tests -v
python examples/fixture.py demo
tradcore analyze demo/set.wav --index demo/index.json -o demo/set.json
tradcore export demo/set.json demo/score
tradcore separate demo/phrase.wav demo/stems
tradcore add demo/archive.db recording-01 demo/set.json
tradcore analyze demo/phrase.wav -o demo/phrase.json
tradcore search demo/archive.db demo/phrase.json
~~~

Expect two accepted exercises in order, IDs 2 and 11, shifted +3 and −4 semitones. The first ends around 34.6 s. Compare with [the example response](examples/set.json). The archive should locate the phrase at a relative shift of +2. Use fresh output paths. The CLI refuses to overwrite an existing analysis or export directory.

## Real music

~~~sh
tradcore analyze recording.m4a -o by-ear.json
python tools/catalogue.py index.json
tradcore analyze recording.m4a --index index.json --progress -o identified.json
tradcore separate excerpt.wav filtered --anchor solo.wav
~~~

The second command fetches the optional full reference catalogue or verifies an existing copy. The frozen digest and source URL are in [tools/catalogue.py](tools/catalogue.py). An upstream change causes a deliberate failure. Review the new snapshot and rerun the benchmarks before passing its digest with --expected. The reference index and personal audio are excluded. Read [NOTICES.md](NOTICES.md) before distribution.

~~~python
from tradcore import analyze_file, takes
doc = analyze_file("demo/set.wav", "demo/index.json")
for hit in doc["accepted"]:
    print(hit["title"], hit["shift"], hit["start_s"], hit["end_s"])
print(takes(doc, hypothesis=0, part="A", bar=3))
~~~

## Where to start

| Audience | Files |
|---|---|
| Application developers | [Contract and edge cases](docs/contract.md), [JSON Schema](docs/analysis.schema.json), [release gates](docs/release.md) |
| Signal processing | [Public API](src/tradcore/__init__.py), [orchestration](src/tradcore/engine.py), [DSP](src/tradcore/_dsp), [archive](src/tradcore/archive.py) |
| Research | [Reproduction guide](research/README.md), [aggregates](research/results/metrics.json), [preprint](paper/TradCore.pdf) |
| Build and QA | [Package](pyproject.toml), [tests](tests), [CI](.github/workflows/test.yml), [manifest](SHA256SUMS) |

To verify the unpacked source tree run sha256sum -c SHA256SUMS. The ZIP is a source snapshot. It intentionally excludes Git internals and machine-specific binaries.
