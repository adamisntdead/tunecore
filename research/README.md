# Reproduction guide

Run from the top of the repository after installing the SDK. Current entry points live in bench. Results contains row-level CSVs and a derived JSON summary. Legacy retains historical experiment code and tables for inspection. No network is needed for the following checks after installation.

~~~sh
export OPENBLAS_NUM_THREADS=1
python research/bench/report.py > /tmp/metrics.json
diff research/results/metrics.json /tmp/metrics.json
python -m research.bench.exercises > /tmp/exercises.csv
python research/bench/gestures.py
~~~

On the reference machine, the 24 exercise rows reproduced exactly. The gesture check uses the legacy generators and compares each case's hit and extra or call counts to the historical rows. Seeds 18001–18080 cover tempo jumps, 28101–28160 add warp and interference, and 3400–3559 cover four gesture types. Single-threaded BLAS is recommended. Floating point or compiler differences can change close decisions.

## Dataset boundaries

| Results | Inputs | Meaning |
|---|---|---|
| exercises.csv | Generated 24-setting catalogue and sounds | Two examples per signed shift. Query melodies change tempo, pitch detail and timbre. The interfering line comes from a second exercise. Blank rank counts as a miss. |
| external.csv | Fifteen previously examined tuneset recordings | Standard API with five-second stride. Every other window contributes to the ten-second rank comparison. Negative runs remove all 15 target IDs at once. |
| archive_real.csv | Same recordings in external.csv row order, zero-based | First ten seconds against events from 15 s onwards, all sources in the candidate pool. Transcription occurs once per file. No overlapping events or catalogue IDs enter the comparison. |
| replay.csv | Twenty private development files | File IDs follow sorted relative paths. Times are approximate wall seconds for parallel worker jobs. The two files exceeding five minutes were rerun after adjusting run splitting. No cross-hardware timing claim. |
| case.csv | Development file 15 | Earlier manually guided starts and current automatic times. These annotations share information with the analysis and are unsuitable as blind labels. |

To reproduce data-dependent runs, acquire authorised local inputs separately. Use the 15 audio basenames in legacy/v7/audit7.csv with batch external and CSV annotations from https://github.com/pierrebeauguitte/tuneset. The 15 targets in legacy/v7/external_ids.csv retain the original proxy mapping. Historical recordings and snapshots may change or become unavailable. No audio download is performed by these scripts.

~~~sh
python research/bench/external.py AUDIO_DIR ANNOTATIONS_DIR index.json > /tmp/external.csv
python research/bench/archive_real.py AUDIO_DIR > /tmp/archive_real.csv
python research/bench/replay.py index.json PRIVATE_OUTPUT_DIR FIRST_PRIVATE_DIR SECOND_PRIVATE_DIR > /tmp/replay.csv
~~~

The private replay writes individual analysis documents. Use a fresh private destination. It scans .m4a files directly under each input directory. Summary times are rounded per recording. Individual recordings were used repeatedly in development. Dataset labels and file counts are distinct from session counts.

## Historic experiments and weights

The archival directories are frozen research material. Earlier paths, filenames, relative dependencies, unbundled data and optional tools can be required. Personal filename labels were substituted with development codes where practical. Archived instructions describe their original environments. Import only tradcore in application code.

* v5 contains the synthetic pitch-class fit (train.py), the logistic window filter (gate.py), link generation, window tables and retrieval experiments. IDs divisible by ten are held out of the pitch-class fit only. The gate uses development positives and target-removal negatives. Neither establishes independence for later evaluation.
* v6 contains initial_fit.py, fit.py, simulate.py and augment.py for melody models. The mask training in learnmask.py used superimposed excerpts from the 13-file development subset. The six-file pairs.csv uses separate source recordings, prior to adding the case-study recording. Experimental dependencies include scikit-learn, threadpoolctl and edlib. The original model inputs and exact training environments are incomplete. Inference uses the frozen NPZ arrays under src. The FolkFriend WASM and web-transcriber proxy results in comparison6.csv are historical. The necessary external executables, databases and recordings are excluded.
* v7 includes acoustic timing, allegiance to a setting, alignment and rejection experiments. Use reorder.csv for the shift-corrected study, audit7.csv for revised development thresholds and sensitivity.csv alongside fresh.csv and family.csv for label sensitivity. initial_reorder.csv and before.csv document earlier methods. The archive's separate HTML demos, user recordings and previous per-recording folders are omitted. For the historical generated annotation protocol, make a disposable copy of v7 with ../tuneset-master/annotations and ../index.json, compile retrieve.cpp as retrieve.so using C++17 -O3 -ffast-math -shared -fPIC, then run fresh.py, repair_labels.py and family.py in order on Linux. These scripts overwrite their local results.

## Prospective blind comparison

Reserve independent sessions and get recording consent. Hold out performers, venues and melodic families where feasible. Freeze the index, feature settings and all system versions before opening adjudicated references. Include short, long, transposed, ambiguous and absent material. Keep every failure and timeout. Use the same clip boundaries for all systems. Never send recordings to third-party services without permission.

Prepare gold.csv with session,clip,target and each system CSV with clip,pick,accepted. Use opaque unique clip IDs. Blank target indicates a verified absent item. Blank pick means no candidate and blank accepted means abstention. Adjudicate synonyms before scoring and keep family-level evaluation separate from exact ID. Log unresolved reference labels separately. Do not silently treat unresolved labels as absent.

~~~sh
python research/bench/blind.py gold.csv system-a.csv system-b.csv
~~~

The scorer rejects missing and duplicate predictions, reports rank-one accuracy on positives, coverage, precision, recall and false acceptance among negatives. Intervals use 2,000 session bootstrap samples with seed 137 and omit undefined draws per metric. With few sessions they can be unstable. It scores submitted outputs only. It cannot certify blindness and does not invoke other systems.

## Paper

The six-page preprint and LaTeX source are in paper. To rebuild figures install matplotlib. Run python figures.py followed by tectonic TradCore.tex from that directory. The supplied vector figures are sufficient for a LaTeX rebuild. The first compilation may download TeX support files. No paper has been submitted.
