# TradCore 7

Local signal processing and retrieval only. Python API, command line, C++ alignment kernels, tests and numerical results. No frontend or private audio is bundled. The example outputs include file names and estimated pitches.

## Run

Tested with Python 3.12, NumPy, SciPy, Linux, FFmpeg and g++ with C++17. Node 18 or newer parses ABC in catalogue mode only. Run from a writable copy. Install dependencies and execute from the extracted directory.

```sh
python3 -m pip install numpy scipy
export OPENBLAS_NUM_THREADS=1
python3 -m unittest -v test_core
python3 core.py recording.m4a -o by-ear.json
curl -fL https://folkfriend-app-data.web.app/folkfriend-non-user-data.json -o index.json
python3 core.py recording.m4a --index index.json -o matched.json
```

The Python entry points are core.analyze_pcm(mono_samples, index=None) for finite mono PCM at 12000 Hz and core.analyze_file(path, index=None) for FFmpeg-readable audio. Both return JSON-compatible dictionaries. The first call compiles local libraries for catalogue use. The CLI writes to stdout by default. Keep the index local. Its tested SHA256 was 1cac9c638169ab090d5532a211ef20a8c7cc288460d137a3e449588a3a18820c.

Use accepted for automatic IDs. Hypotheses include rejected candidates and the reasons for withholding them. A recording-level matches status means at least one segment passed. It does not imply that every segment passed. Unknown in audio-only mode means no ID was requested. Events are [start, end, MIDI]. Ornaments are [kind, start, end, main MIDI]. Phrases are [similarity, first_start, first_end, second_start, second_end]. All of those offsets and per-part edges are in 5 ms frames, with exclusive ends. Divide by 200 for seconds. Pulse estimates are frames per eighth note sampled once per second. Group start and end are approximate seconds. Coverage measures how much of a padded interval the selected alignments occupy. Neither it nor a similarity score is a probability.

## What changed

- The audio-only pass combines pitch changes, attack periodicity and note-length evidence in a locally varying pulse model. A dynamic program discourages abrupt changes without banning them. Stable material retains the longer-window estimator. A second search compares 32-pulse windows on a normalized timeline using register and pitch class. It can return up to five phrase pairs without a tune name. These are similar fragments and may cross formal boundaries.
- The catalogue pass proposes IDs and transpositions from overlapping 10-second windows. ABC is parsed into written sections including four-bar sections, with fallback pitch extraction for passages skipped by repeat playback. The engine aligns each candidate section independently across multiple rates, then chooses a high-scoring non-overlapping sequence. It never requires AABB or a specific number of passes. Slight overlaps and short gaps can be reconciled at their boundaries.
- Consensus reports a pitch class only with at least three strong aligned readings and 70% agreement. Octaves, disagreements, durations and ornamentation remain uncertain. Abstentions are explicit. The exact-ID gate checks retrieval support, competing margin, coverage, median score, repeated support and evidence for at least two strains. It intentionally defers many short, single-strain or ambiguous recordings. Several settings of one tune can split the vote.
- Current limitations include octave errors, multi-player interference, irregular time signatures, unusual endings, omitted strains, and confusion among near-duplicate tune IDs. On long sets adjacent hypotheses may overlap. The tracker decodes a complete input into memory and the catalogue search is serialized per process. This is a research engine, not a streaming implementation.

## Evidence and regression checks

The recordings and labels are correlated. Clip counts must not be interpreted as independent performances. No metric below verifies bow direction or accuracy on expert-labelled live ornaments.

1. The 20 recordings yielded 29 named candidate runs and one unresolved recording. Of the 29 candidates, 20 pass the exact-ID gate. See summary.csv. The directory named query corresponds to Kinny Cally Hill. Its setting 8411 aligned AABBCCAABBCC automatically. The 12 starts differed from the earlier manual estimates by a median 45 ms and maximum 130 ms. This was development material. The exact ID was deferred because the competing entry was also Kinny Cally Hill. The dev14 example remained unnamed but the first pair covers roughly 28.45–33.85 and 36.55–41.99 seconds.
2. reorder.csv covers 16 artificially reordered audio files made from eight existing performances. All 96 starts were located within 250 ms and all 16 orders recovered. Cuts, part labels and catalogue transpositions came from the prior alignment. This tests the alignment stage conditional on a correct template and shift. An earlier harness applied a known transposition twice. The included rerun corrects that error.
3. jig.csv contains 80 synthetic tempo-jump performances with 480 triplets. Hits within 65 ms improved from 238 to 416, with extra detections falling from 249 to 1. drift.csv adds continuous speed changes, pitch drift, echo and noise on 60 other examples. V6 found 147 of 360 with 116 extra detections. V7 found 234 with 18 extras. The simulator has simple synthesized timbres and repeated three-note patterns. On the prior 160-case synthetic test the four aggregate hit and call counts remained unchanged. See regress.csv and v6-synthetic.csv.
4. before.csv and audit7.csv compare exact-ID decisions for 13 single-target prior recordings and 15 external recordings, each searched twice. Prior searches used overlapping windows. External searches used non-overlapping windows. The initial gate accepted 27 of 28 correctly with targets present and four wrong IDs after removals. The revised gate accepted 26 correctly and no wrong IDs in the removal run. These clips informed threshold selection. They are development checks. Prior removals also excluded linked IDs.
5. fresh.csv uses 15 additional pieces from the same public annotation corpus rendered from human note times with new timbres, shifts and tempi. Their original audio was not used. ID mapping used six-pitch-class overlap, so it is only a provisional key. The frozen gate accepted 10 correctly, deferred five and accepted one other ID in the removal test. Inspection revealed questionable labels for Din Tarrant's, Get Up Old Woman and The Munster Bank. sensitivity.csv revises these by title, removes both sets of IDs and repeats scoring without changing the engine. With this mapping, 55/58 top picks agreed, 10/15 recordings were accepted correctly, and three other IDs passed under removal. Two competing entries carry the queried names among their aliases. Munster Bacon mapped to Munster Grass. Count all three as exact-ID failures. The sensitivity run is post hoc, not blind.
6. family.csv additionally removes direct aliases and catalogue relatives sharing at least eight seven-interval patterns and 32% of the smaller pattern set, against the 18 anchor IDs. This changes only the search database. It cannot certify every family member is gone. The broader exclusion removed 208 IDs, after which all 15 probes were deferred or rejected. This easier negative test does not erase the three exact-ID failures. family_removed.json records the actual list.

## Replication

The supplied result directories contain diagnostics on cached pitch tracks. Their times use 5 ms frames in JSON and seconds in CSV. The generic API is core.py. The experiment scripts expect the original research folder layout and a Linux fork context. Unit tests require no recordings. For the generated triplet tests run the following in the package directory.

```sh
python3 challenge.py > new-jig.csv
python3 drift.py > new-drift.csv
python3 stress.py 3400 3560 > new-regress.csv
```

For the additional annotation challenge put the [tuneset](https://github.com/pierrebeauguitte/tuneset) repository in ../tuneset-master and the index at ../index.json. Compile retrieve.cpp with c++ -std=c++17 -O3 -ffast-math -shared -fPIC retrieve.cpp -o retrieve.so. Run fresh.py, repair_labels.py and family.py in that order. The other research scripts expect the original private audio and earlier V5/V6 outputs, which are not distributed. The reference corpus is described in the [ISMIR paper](https://archives.ismir.net/ismir2016/paper/000148.pdf). Reference catalogue via [FolkFriend](https://github.com/TomWyllie/folkfriend) and [The Session](https://github.com/adactio/TheSession-data). Derived catalogue information is provided under ODbL 1.0. The ABC parser uses abcjs under its included licence.
