# Portable API v1

The [C header](include/tunecore.h) is the binary boundary. The portable protocol differs from the Python research SDK. All calls are synchronous and local. Use one exclusive handle on a serial analysis queue. Never call it in an audio callback.

## Transport

1. Allocate with tc_new. Encode the JSON request as UTF-8 without a terminator. Include an op string. Optional binary data follows the header in the same buffer.
2. Reserve the combined length with tc_input. Reject null and lengths above 96 MiB. Copy the header and payload. Call tc_run with the header byte count only.
3. Copy tc_len bytes from tc_output before the next operation. Code 0 gives {"api":1,"result":…}, −1 gives {"api":1,"error":"code"}, 1 gives raw bytes. Only midi, stretch and focus succeed with bytes. Check the major version and ignore extra fields. Never free returned buffers. Free the handle exactly once with tc_free.
4. Swift and Java expose the envelope bytes and throw on engine errors. Web and Python unwrap result. See the [integration examples](README.md).

Numbers are finite. Audio is little-endian mono Float32, normally within [−1,1]. Inputs above magnitude 16, NaN and infinity are rejected. Raw audio operations other than push require 12 kHz. All times except explicit sample counts are **integer frame indices at 5 ms**, relative to the start of decoded audio. Ranges include start and exclude end. Clamp the final frame to samples / 12000 seconds. IDs are strings, scoped to the catalogue digest. Use locally unique IDs such as local-UUID for personal tunes. Never coerce IDs to numbers.

## Lifecycle

| Request | Binary input | Result and invariants |
|---|---|---|
| {"op":"info"} | — | Engine version, internal rate, frame_ms and hard max_seconds. |
| {"op":"load"} | Decompressed TCD1 | settings count, templates count, sha256 of source JSON. Replaces current catalogue and clears scores on success. |
| {"op":"scores"} | Decompressed TCS1 | Same fields. Requires the same snapshot and setting order. Invalid replacements preserve the installed data. |
| {"op":"unload"} | — | Clears catalogue and scores. All three pack operations require idle. |
| {"op":"find","q":"jig"} | — | Up to 50 distinct tunes by case-insensitive substring in primary title or exact tune ID. No alias expansion. |
| {"op":"setting","sid":"2"} | — | Setting metadata and abc body, null if scores absent. Treat as text. |
| {"op":"query"} | Exactly 120000 samples | status provisional or unknown, tuning_cents and picks. Requires a catalogue. No rejection guarantee on noise. |
| {"op":"start","rate":48000} | — | Begins a stream with optional integer Hz from 12000 to 96000, default 12000. Does not require a catalogue. |
| {"op":"push"} | One nonempty block of at most ten seconds | Cumulative internal samples and only newly available windows. Preferred batches are 100–500 ms. The rate converter holds a small lookahead until finish. |
| {"op":"finish"} | — | Ends the stream and returns the full analysis. Also returns to idle on short input. Requires at least one second. |
| {"op":"cancel"} | — | Discards the active stream, safe while idle. Enqueue between calls. It cannot interrupt work already running. |

Use push for captured audio. With a catalogue, ten-second windows start every five seconds. A new provisional suggestion can appear after ten seconds. Additional buffered samples may be needed at non-native rates. Read finish even if no live windows have arrived. Without a catalogue, no identification windows are generated. Transcription remains available with the same audio. The six-hour limit is a hard bound. Actual recording duration needs validation. Keep source audio separately for playback and crash recovery.

## Reading finish

The generated fixture contains a full example in analysis.json. Validate the unwrapped response against [the portable JSON Schema](contracts/analysis.schema.json). The event, gesture and repeat arrays are independent of catalogue alignment.

| Field | Contents |
|---|---|
| frame_ms, samples | 5 and the number of resampled PCM samples. |
| windows | Each has start, tuning_cents and up to three picks. Each pick contains tid, sid, title, mode, meter, dance, score and shift. The last two are a ranking heuristic and semitones to add to the catalogue setting to match the player, wrapped into −5 through +6. Residual tuning is in cents. |
| events | Sorted disjoint [start,end,MIDI] sounding notes. Missing intervals are rests or uncertain material. |
| ornaments | [kind,start,end,MIDI] hypotheses. Kinds are roll, cut, triplet and treble. Timing alone cannot establish a bow stroke. |
| pulse_frames | One estimate per second of frames per quaver, default 32 when evidence is unavailable. |
| block_tuning_cents | One local estimate per 12-second block, including the last partial block. |
| phrases | Up to 12 nearby repeat pairs [similarity,start1,end1,start2,end2]. These can exist with no title. |
| timeline | Contiguous coverage. Rows have start, end and state unassigned, supported or review. Assigned rows have a zero-based group index into groups. A single isolated window remains provisional. |
| groups | Approximate runs of windows. Metadata, start, end, shift, decision, reasons, coverage, items and consensus. Runs over 60 windows can split. A group can have no aligned items. |

Use group spans for navigation. Use item.edges for looping. Alignment searches a padded range, so a take can extend outside an approximate group. Each item contains part, quality, edges and observed. Edges has one extra boundary. Each observed quaver cell is a MIDI number or zero for missing. The optional group unit is the number of quaver cells in a nominal bar. Consensus is by part, then positions. Each position has reference MIDI after shift, pitch_class (C is zero, null means insufficient support), support and total. Require at least three consistent takes and 70% agreement before displaying a pitch-class change.

Supported means the current heuristic checks passed. Reasons for review are support (insufficient repeated votes), margin (a close alternative), no_template, repeats (insufficient distinct and recurring parts) and alignment (weak quality or coverage). A missing score pack makes all groups review-only. Neither scores nor coverage are calibrated confidence percentages. Never automatically promote a provisional pick to a saved decision.

## Editing, practice and export

These operations can be issued on an idle handle without reloading the catalogue.

| Operation | Request fields | Result |
|---|---|---|
| review | timeline and ordered edits, each {start,end,tid} | Updated timeline. A string ID confirms a region. Null clears it. An edit splits or replaces every intersected row. Remaining fragments keep their group indices. Undo by replaying the desired prefix against the original timeline. |
| takes | group object, part string and one-based bar | All complete occurrences in order with item index, start, end, quality and observed. Missing bar gives an empty list. Missing unit gives no_template. |
| stretch | speed from 0.5 to 1.25, 0.25–30 s of audio | Pitch-preserving waveform overlap-add preview, raw 12 kHz floats. Length is rounded input length divided by speed. Keep selections in source time. |
| focus | 1–30 s of mixture followed by optional anchor audio, anchor_samples from 0 to 120000 | Raw foreground estimate, same length as mixture. For residual subtract from the original mixture. The anchor must be included in the payload. This is a harmonic filter with optional spectral conditioning. |
| archive | events for the query, records array of {id,events} | Up to ten matches with id, start, end, shift and score. Positive shift means the archive plays higher than the query. No automatic acceptance. |
| midi | events | Standard MIDI file bytes with 1 ms ticks. |
| abc | events, optional pulse in frames per quaver from 10 to 100, default 32 | Object with abc text. Approximate, unmetered draft in C spelling with arbitrary line breaks. |

All input event triples must be sorted, disjoint, positive in duration, MIDI 1–127 and within 4,320,000 frames. Archive search removes notes shorter than 50 ms and merges close repetitions of the same pitch class. Supply 8–128 retained query notes spanning at least four pitch classes. For big archives use batches of complete records, merge on descending score and keep the first ten. Stop between batches to cancel.

## Library transaction

The engine has no implicit persistent state. Send the previous result.state and an array of actions as one library request. Omit state on first use. Empty actions recompute derived values. Persist only after the whole request succeeds.

~~~json
{
  "op":"library",
  "actions":[
    {"type":"session","id":"s1","sets":[["2","11"]]},
    {"type":"bookmark","id":"s1","at":1200},
    {"type":"status","id":"2","status":"join"}
  ]
}
~~~

Session replaces the ordered sets for an ID. Correct uses session id, zero-based set and position, and tid to replace one tune ID. Bookmark adds a unique frame to an existing session. Delete removes a session and its bookmarks. Status takes tune id and status in start, join, rusty, learning, want or recognise. Forget removes a tune's status. IDs are nonempty strings of at most 256 UTF-8 bytes. Hosts must check bookmark times against the recording's length.

The response contains state (version 1, sessions, repertoire, bookmarks), complete, total, transitions and learn. A set is complete when every distinct ID has start or join status. Learn ranks unknown tunes by additional complete set occurrences, then distinct sessions, then plays. Each entry has tid, sets_unlocked, sessions and plays. Transitions is a nested map of ordered adjacent tune counts within sets. In the example above, learning 11 unlocks one set. Use one durable transaction for the range edits, set membership and returned library state.

## Error handling

| Codes | Recovery |
|---|---|
| busy, idle | Check stream ownership. Never interleave capture sessions. |
| rate, block, pcm, short, ten_seconds, session_limit | Check input conversion and length. Cancel and restart from saved audio after a failed push. Split long recordings before the limit. |
| no_catalogue, no_template | Offer offline pack installation or continue with transcription. |
| checksum, snapshot, format, truncated, trailing, setting, settings, part, parts, pitch, catalogue_limit, utf8 | Reject the pack. Keep the prior verified snapshot. |
| phrase, excerpt, anchor, speed, pulse, bar, time, range | Change selection, parameters or source clip. |
| json, length, op, query, sid, actions, action, library, status, id, note, events, records, timeline, edits, items, session, sets, set, position, bookmarks | Validate client data and version. Preserve the previous state. |

Unknown codes should present a recoverable analysis failure. Never write an error response over a valid result.

### Persistence adapters

An optional [SQLite migration](contracts/storage.sql) provides the mobile schema. Apply once to a new store and check user_version on reopen. Enable foreign keys for each connection. In IndexedDB mirror the tables as object stores with the same keys and use one read-write transaction. Store JSON values directly on web. Store media separately from analysis metadata.

Take a snapshot of the recording and library revisions, apply the pure review and library operations outside the transaction, then start the write transaction. Update each affected row only if its revision still matches. Increment the revision and check that one row changed. Roll back on a conflict, read the current state and replay edits against it. Insert a fresh run for reanalysis. Keep existing decisions tied to their original run until explicitly reconciled. For deletion also apply the library delete action, queue the media key for removal and delete the recording. The native schema cascades to analysis and decisions. On web delete related keys explicitly. Retry failed media cleanup on next launch.
