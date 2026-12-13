# Application contract v1

Import from tradcore. Names under _dsp are internal. Use a worker process per active analysis, keep a single immutable reference snapshot per worker and limit the process pool to available memory. All APIs run locally. Persist your own opaque recording ID, user corrections and original media separately from engine results. Never overwrite the original result with a confirmed title.

## Calls

| Python | Input and output |
|---|---|
| query_pcm(audio, index) | Exactly 120,000 mono samples. Returns schema_version, catalogue_sha256, status provisional or unknown, tuning_cents and picks in the window format. No full tracking or strain verification. Silence gives no picks. Noise and speech may yield misleading suggestions. |
| analyze_pcm(audio, index=None, progress=None) | At least one second of real finite mono PCM sampled at 12 kHz. Supply normalized float samples, ideally in [−1,1]. Returns the analysis schema. |
| analyze_file(path, index=None, progress=None) | Local media via FFmpeg. Temporary float PCM consumes about 173 MB per hour. Paths are local filesystem paths. |
| takes(doc, hypothesis, part, bar) | Index hypotheses from zero, label strains A, B, … and number bars from one. Returns start_s, end_s, quality and observed MIDI cells for every complete occurrence. Missing bar returns an empty list. A reviewed candidate can be auditioned. |
| export_midi(doc), export_abc(doc) | MIDI bytes retain event timing on a 1 ms tick grid. ABC text is an approximate quaver sketch with arbitrary line breaks. C is a spelling convention. No verified meter or key is implied. |
| separate_pcm(audio, anchor=None) | Same PCM format. Use a short excerpt. Returns foreground and input minus foreground. Optional 5–10 s target example in similar acoustics, recorded separately from the mixture. At most ten seconds are used. |
| Archive(path).put(id, doc), .delete(id), .search(doc, limit=5) | SQLite upsert, delete and ranked local matches. Use an opaque nonempty string ID. Query phrases require 8–128 retained events and at least four classes. A positive shift means the archive plays higher. Scores are length-normalized edit scores. No unknown gate. |

Call progress with a keyword argument. It receives (stage, seconds_processed, duration_s) at tracking start, after each full retrieval window and at alignment start as applicable. It is an activity notification. Only a returned result signals success. A raised exception cancels at the next callback. For hard deadlines terminate the isolated worker. The API raises ValueError on invalid PCM, filesystem errors on missing paths and subprocess errors for decoder or parser failures. Keep failure distinct from an unknown tune. The CLI uses nonzero exit codes on errors.

## Reading an analysis

Validate against analysis.schema.json (Draft 2020-12). Clients should ignore additional fields and check schema_version. The schema covers analyze_file and analyze_pcm. Times are relative to the beginning of decoded audio. Endpoints are exclusive.

* status matches means at least one accepted run. review means there are credible alternatives with no accepted run. unknown covers disabled catalogue lookup, inadequate evidence, clips shorter than ten seconds and failed verification. Inspect reason and catalogue_sha256. An omitted index is valid.
* timeline covers the entire recording without overlaps. matched references a zero-based hypothesis. conflict denotes competing accepted spans. unassigned can represent speech, silence, unidentified melody, rejected candidates or timing margins. A matched span includes any internal gaps between its first and last aligned strain. Use items for precise loops.
* accepted contains aligned outer spans in seconds. hypotheses start and end are approximate retrieval boundaries in seconds. Each hypothesis contains a decision, reasons, winning fraction, margin, approximate key, shift, strain templates, coverage, alignment items and consensus. tid and sid are opaque strings for tune and setting. IDs are meaningful within the identified snapshot.
* windows contains ten-second provisional results at five-second spacing with up to three picks each. Scores, quality, coverage and margins are heuristic. Do not display them as percentages of certainty. A signed shift wraps by octaves into −5 through +6. Tuning is the residual in cents.
* events are [start, end, MIDI]. ornaments are [kind, start, end, MIDI]. phrases are [similarity, firstStart, firstEnd, secondStart, secondEnd]. These three arrays and item edges use **5 ms frame indices**. Multiply by 0.005 and clamp to duration_s. The last partial frame can extend by less than one hop.
* pulse_frames is sampled once per second and measures frames per estimated eighth note. Each aligned item has edges with one more boundary than observed cells. Zero in observed is missing. In consensus, pitch_class 0 means C and null means abstain. A consensus change flag compares pitch classes with the transposed template. Each item's bpm assumes three eighths per beat when the bar length is divisible by three, otherwise two. Treat irregular metres cautiously.
* Melody events and gesture proposals come from the mixture. The API does not silently substitute reference pitches or automatically run separation. To transcribe a filtered excerpt, explicitly pass the foreground to analyze_pcm and keep both results.

## Operational boundaries

Use trusted local files and catalogues. Run media decoding and catalogue parsing with resource limits if exposed through a server. Analysis has no network dependency after installing and provisioning assets. The optional fetch utility is separate. This package provides no authentication, upload service or encrypted storage. The archive stores event times and pitch classes in plain SQLite. Protect the file, backups, logs and original recordings under the app's privacy policy. Recording consent and deletion workflows belong in the host app.
