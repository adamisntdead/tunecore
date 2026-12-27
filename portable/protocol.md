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
| {"op":"start","rate":48000} | — | Begins a stream with optional integer Hz from 12000 to 96000, default 12000. Optional picks from 3 to 10 sets the candidates kept per window, default 3. Optional live true adds rough notes to each push. Does not require a catalogue. |
| {"op":"push"} | One nonempty block of at most ten seconds | Cumulative internal samples and only newly available windows. Preferred batches are 100–500 ms. After live true also notes, see below. The rate converter holds a small lookahead until finish. |
| {"op":"finish"} | — | Ends the stream and returns the full analysis. Also returns to idle on short input. Requires at least one second. |
| {"op":"cancel"} | — | Discards the active stream, safe while idle. Enqueue between calls. It cannot interrupt work already running. |

Use push for captured audio. With a catalogue, ten-second windows start every five seconds. A new provisional suggestion can appear after ten seconds. Additional buffered samples may be needed at non-native rates. Read finish even if no live windows have arrived. Without a catalogue, no identification windows are generated. Transcription remains available with the same audio. The six-hour limit is a hard bound. Actual recording duration needs validation. Keep source audio separately for playback and crash recovery.

With live true, notes in each push result holds the newly settled [start,end,MIDI] notes, often none. A note is given out once, in order, and never changes. It usually arrives about a second after it ends. These notes come from a quicker pass with little context, so replace them with events from finish. They do not affect finish. The pass makes tracking cost roughly three times as much, so start without it on slow devices.

## Reading finish

The generated fixture contains a full example in analysis.json. Validate the unwrapped response against [the portable JSON Schema](contracts/analysis.schema.json). The event, gesture and repeat arrays are independent of catalogue alignment.

| Field | Contents |
|---|---|
| frame_ms, samples | 5 and the number of resampled PCM samples. |
| windows | Each has start, tuning_cents and up to three picks, or the number requested at start. Each pick contains tid, sid, title, mode, meter, dance, score and shift. The last two are a ranking heuristic and semitones to add to the catalogue setting to match the player, wrapped into −5 through +6. Residual tuning is in cents. Each tune appears once per window, with its best setting. |
| events | Sorted disjoint [start,end,MIDI] sounding notes. Missing intervals are rests or uncertain material. |
| ornaments | [kind,start,end,MIDI] hypotheses. Kinds are roll, cut, triplet and treble. Timing alone cannot establish a bow stroke. |
| strikes | [frame,log odds] wherever a held pitch may have been struck again, in order. Most are not real, so events ignores them. Pass them to notate, which weighs them against the rhythm. |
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
| notate | events, optional pulse_frames, ornaments and strikes from finish, and the fields below | A readable ABC draft with metre, key and bar lines. See [Notation](#notation). |
| abc | events, optional pulse in frames per quaver from 10 to 100, default 32 | Object with abc text. Approximate, unmetered draft in C spelling with arbitrary line breaks. |

All input event triples must be sorted, disjoint, positive in duration, MIDI 1–127 and within 4,320,000 frames. Archive search removes notes shorter than 50 ms and merges close repetitions of the same pitch class. Supply 8–128 retained query notes spanning at least four pitch classes. For big archives use batches of complete records, merge on descending score and keep the first ten. Stop between batches to cancel.

## Notation

Notate writes one monophonic passage as ABC the way a player would. Quavers are the unit. It finds the tempo as it drifts, the metre, the key, the pickup and the bar lines, then writes four bars to a line. Pass one tune at a time, because a passage gets one metre and one key. Times are absolute frames, so a slice of a long session keeps its place.

~~~json
{
  "op":"notate",
  "events":[[4300000,4300028,69],[4300030,4300058,74]],
  "pulse_frames":[30.0],
  "ornaments":[["roll",4300000,4300090,69]],
  "strikes":[[4300060,-0.8]],
  "title":"Sé 🎻",
  "hint":{"meter":"4/4","mode":"Dmajor","dance":"reel"},
  "meter":"4/4",
  "mode":"Dmajor",
  "pickup":1
}
~~~

| Request field | Meaning |
|---|---|
| events | Required, at most 200,000. An empty array gives one bar of rest. |
| pulse_frames | The whole array from finish, one value per second from frame 0, even when events is a slice. |
| ornaments | From finish. A roll is written as ~ on one long note. Other kinds are ignored. |
| strikes | From finish, in rising frame order. Each may split a held note in two where the rhythm makes that likely. Without them repeated notes often come out as one long note. |
| title | Any text. Control characters and backslashes are removed. |
| hint | A prior from a catalogue match, any of meter, mode and dance. Names it does not know are ignored. The music can overrule it. Transpose mode by the shift of the match first. |
| meter | An order. One of 4/4, 2/4, 3/4, 3/2, 6/8, 9/8 and 12/8. C and 2/2 mean 4/4. |
| mode | An order, such as Dmajor, Edorian or F#minor. Major, minor, dorian, mixolydian, phrygian, lydian and locrian. |
| pickup | An order. Quavers before the first bar line, counted from the first note, less than a bar. |

| Result field | Meaning |
|---|---|
| abc | A complete tune with X, T, M, L, Q and K, and R when the dance hint fits the metre. |
| meter, mode | What was written. |
| pulse | Median frames per quaver. |
| bars | Written bars, counting a pickup. |
| notes | One [char_start,char_end,frame_start,frame_end,MIDI,unsure] per written note, in order. Characters are UTF-16 units in abc, as in JavaScript strings and abcjs startChar. A note tied over a bar line has one entry for each half. Unsure is 1 when the note is worth a second listen, otherwise 0, and only on the first part of a tied note. In simulated takes about one note in twenty is marked, a third of those are wrong, and they include about three in ten of all mistakes. |
| meter_guesses, mode_guesses | Up to four [name, weight] pairs, best first. The weights add up to at most one and rank the choices. They are not calibrated confidence. |

To correct a draft, send the same events again with meter, mode or pickup. Sounds that look like noise between notes are left out, very short grace notes are dropped, and isolated octave errors are moved back. A long gap in the playing is written as a new start on the beat, not as many bars of rest. Light swing is written as even quavers and strong swing as dotted pairs, so the same tune can come out either way.

The constants come from public catalogue settings and simulated performances only. No recording of a real player has been used to tune or to test this operation. Treat the result as a first draft to edit. See tools/eval_notation.mjs for the round trip benchmark. It reads the tunes with abcjs, performs them with timing noise, slips and ornaments, notates them and compares. tools/train_notation.mjs counts the training tunes into src/metre.bin and tools/fit_notation.mjs fits the weights at its end. Both use only the training split. Neither tool is part of a release.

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
| rate, picks, live, block, pcm, short, ten_seconds, session_limit | Check input conversion and length. Cancel and restart from saved audio after a failed push. Split long recordings before the limit. |
| no_catalogue, no_template | Offer offline pack installation or continue with transcription. |
| checksum, snapshot, format, truncated, trailing, setting, settings, part, parts, pitch, catalogue_limit, utf8 | Reject the pack. Keep the prior verified snapshot. |
| phrase, excerpt, anchor, speed, pulse, meter, mode, pickup, bar, time, range | Change selection, parameters or source clip. |
| json, length, op, query, sid, actions, action, library, status, id, note, events, ornaments, strikes, hint, title, records, timeline, edits, items, session, sets, set, position, bookmarks | Validate client data and version. Preserve the previous state. |

Unknown codes should present a recoverable analysis failure. Never write an error response over a valid result.

### Persistence adapters

An optional [SQLite migration](contracts/storage.sql) provides the mobile schema. Apply once to a new store and check user_version on reopen. Enable foreign keys for each connection. In IndexedDB mirror the tables as object stores with the same keys and use one read-write transaction. Store JSON values directly on web. Store media separately from analysis metadata.

Take a snapshot of the recording and library revisions, apply the pure review and library operations outside the transaction, then start the write transaction. Update each affected row only if its revision still matches. Increment the revision and check that one row changed. Roll back on a conflict, read the current state and replay edits against it. Insert a fresh run for reanalysis. Keep existing decisions tied to their original run until explicitly reconciled. For deletion also apply the library delete action, queue the media key for removal and delete the recording. The native schema cascades to analysis and decisions. On web delete related keys explicitly. Retry failed media cleanup on next launch.
