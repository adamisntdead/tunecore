# Engineering handoff

The supported deployment target is an offline Linux process. For an initial integration the app can pass an authorised recording into a job, retain the original while analysis runs, and read the validated response. No UI, cloud service or microphone monitor is bundled.

| Capability | Current evidence | Before product release |
|---|---|---|
| Ten-second suggestions | Real excerpts and key-shift exercises | Freeze unseen musicians and sessions, score latency and wrong suggestions on speech and other music. |
| Full file identification | Window voting, explicit deferrals, multi-strain corroboration | Benchmark competing IDs, single strains and catalogue omissions. Resolve alias families without silently merging settings. |
| Segmentation | Disjoint intervals with unresolved time, tests on generated sets | Measure boundary precision and recall on independently marked natural sets. Long runs over five minutes can appear as multiple hypotheses. |
| Learning from repeats | Time-indexed takes and pitch-class consensus | Expert-check pickups, irregular bars, doubled strains, missing endings and tempo changes. |
| Independent transcription | Scored MIDI and onset recovery | Score duration, octave, rests, notation rhythm and truly absent repertoire with musician labels. |
| Gesture and separation tools | Synthetic gestures and mixes of recordings | Keep experimental. Require adjudicated live annotations and isolated stems before claiming bowing or source identity. |
| Local archive | Exact sequence search over all shifts | Evaluate cross-player recordings, absent queries, latency at large archive sizes and rejection thresholds. |
| Mobile | Versioned response and PCM entry points | Port or replace Python, FFmpeg and Node dependencies. Test memory, pressure, thermal limits, interruption, offline provisioning and background audio on hardware. |

File decoding uses temporary disk. Pitch arrays, search state and results grow with duration. One search index is cached per process. Native search has shared state and is serialized within a process. Do not mutate the index in place. The anchored filter has particularly high intermediate memory use. Run that filter on excerpts. No uninterrupted three-hour trial has been performed.

A release decision needs predeclared targets appropriate to user cost. Record incorrect automatic labels per hour, precision at specified coverage, segmentation error, and the share of recordings requiring correction. Keep paired baselines, versioned data hashes and a regression suite for each failure. A forced top pick alone is insufficient.
