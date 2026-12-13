# TuneCore · product specification for web, iOS and Android

A musician hears a set, remembers the second tune but never catches its name. They should be able to save that moment in one tap, identify the tune in the key it was played in, and practise the third bar of the B part on the way home. An unidentified tune should be just as useful to keep and learn.

This is the proposed first release. Its engine is the [portable SDK](../portable/README.md). [API v1](../portable/protocol.md) specifies the operations the clients share. The product is local-first, requires no account and works offline once provisioned. One device is one library. There is no remote inference, sync service, social feed, analytics or background listening by default.

## Navigation

Four destinations in this order on every platform. Use a bottom bar on phones and a persistent rail on wide screens. Practice opens from a recording or tune. Settings opens from the library. Keep an accessible recording indicator and Stop action visible when navigating.

| Destination | Primary action | Secondary actions |
|---|---|---|
| Listen | Identify a tune | Record a set, import a file, search personal recordings by sound |
| Sessions | Resume the last recording at its bookmark | Search, review suggestions, rename, delete, export |
| Tunes | Find a tune by title or browse saved repertoire | See recorded versions, filter by playing status, open practice |
| Learn | Practise the next tune that would complete a set | Compare repetitions, inspect transitions, change playing status |

## 1. First use and listening

Open straight to Listen. One large Identify button, an unobtrusive Record set action and Import. Show the installed catalogue state and a clear local processing indicator. Provide Try an example using the generated set without requesting permission. Explain recording and storage at the point of use. Ask for microphone access after a recording gesture. If denied, leave import, the example and existing sessions usable.

* **Identify** starts a transient recording. Show level and elapsed time. After ten seconds show the first suggestion and up to two alternatives, tune type, reference mode and signed semitone offset. Label this “Possible match”. Keep listening on request for more evidence. A single window never confirms a tune. Stop the microphone promptly on Stop, cancel or loss of permission. Discard transient audio on dismissal unless the musician chooses Save.
* **Record set** explicitly keeps a local recording. Explain who will be able to hear it and remind the user to get consent. Keep a large Mark button during recording. Save the original, record bookmarks immediately in audio time and stream chunks to the engine. Show processed time separately if analysis falls behind. Make Stop available even during a slow search. Stop capture first, drain queued audio, then finish the analysis in a worker. Offer Save recording even if analysis fails.
* **Import** decodes the chosen audio locally. Show file length, progress, cancel and retry. Never modify or remove the source file. Reject corrupt or unsupported media with an actionable message, without creating an empty session.
* **Find in my sessions** takes a short recording or a selection. Use its independent events as the archive query. If it is too short or repetitive, ask for a longer, varied phrase. Rank matching excerpts with jump-to-play and relative key. Require audition before linking an unknown. Check the direction of archive shift in the protocol.
* **Offline** with the core alone supports recording, notes, repeats by ear, export and personal search. With the recognition pack add suggestions and catalogue search. With the score pack add reference notation, aligned bars and verification. An unavailable pack is a distinct state. Never show a failed download as “No tune found”.

## 2. Session review

A session has a local title, date, duration, optional notes, a scrubber and an ordered timeline. Play from any row. A bookmark jumps to its exact position. Show gaps as playable “Unidentified” spans. Keep original mixture playback one tap away.

| Engine evidence | Display and behaviour |
|---|---|
| Provisional window | “Possible match” with alternatives. Never saved as confirmed by inference. |
| supported | Suggested title with repeat sequence, setting and key offset. Offer Confirm or Change. |
| review | “Check this” with the leading candidate, alternatives from nearby windows and the reason in plain language. |
| unassigned | “Unidentified”. Offer loop, name locally, search catalogue or personal archive. |
| confirmed | User decision. Preserve it through reopening, analysis updates and catalogue changes. |

The editor selects a time range by dragging either edge or using accessible nudge controls. Allow split, merge, clear, confirm, choose another candidate, type a title, mark a set break and undo. Use the review operation to replace any range. Assign a local opaque ID to a named tune absent from the catalogue. Keep original suggestions accessible in Details. A corrected title must never imply that the old setting's bar alignment is valid for the new title. Suppress those loops unless the musician opens the original suggestion explicitly.

On Save, write the chosen set boundaries and ordered confirmed IDs to the library. Count one entry for a continuous performance, regardless of repeated strains. Preserve distinct appearances later in a set. A gap must not manufacture an adjacency or make an incomplete set count as learned. Use a unique local placeholder per unresolved musical slot and display “Identify this tune” for those recommendations. Exclude speech and breaks explicitly. Never infer that the user plays a tune just because it was recorded.

## 3. Practice and repertoire

The tune page shows the chosen name, alternate local names, playing status, reference setting and recorded performances. Keep the actual performance, the catalogue ABC and the independent draft on separate labelled views. Display the reference mode and offset independently. Do not silently substitute reference notes for missing observations.

* Tap a strain such as B, then bar 3. Audition each complete occurrence in recording order using takes. Highlight discrepancies from the transposed reference only where there is consensus. Missing evidence is blank. If there is no template, offer suggested repeat pairs and free selection.
* Loop selected audio with adjustable start and end. Offer 0.5×, 0.75×, 1× and 1.25×. Use the original at 1×. Render slowed excerpts off the audio callback, keep the same pitch and allow switching takes at the next loop. Give any loop a short edge fade. Disable audio actions if no media remains.
* Offer “Focus melody · experimental” for short selections. A separate clean sample can guide the estimate. A/B the result against the mixture at safe, comparable levels. Label roll, cut, triplet and treble suggestions as tentative. Never identify a particular player or bow direction from them.
* Export the chosen MIDI, ABC draft or session JSON using an explicit save action. Label approximate notation. Only share recordings on a distinct, deliberate user action with a preview of included content.
* The six statuses are “Can start”, “Can join”, “Rusty”, “Learning”, “Want to learn” and “Recognise”. Only the first two count toward completed sets. Show Learn suggestions with the actual count of additional complete set occurrences and links to the source sessions. Show observed transitions as counts. Avoid implying that rare transitions are impossible.

## 4. Data and recovery

The native and browser hosts supply durable storage and platform lifecycle integration. Keep the following logical records locally. Use one transaction for related metadata changes. Preserve a revision token to prevent two tabs or a stale analysis job overwriting a newer edit.

| Record | Minimum fields |
|---|---|
| Recording | Opaque local ID, created time, title, source duration, optional managed media key, notes, bookmarks, capture/analysis state |
| Analysis | Recording ID, revision, engine version, API major, source catalogue digest or null, template availability, immutable finish result |
| Decisions | Recording ID, base analysis revision, ordered range edits, set boundaries, local title/ID mapping |
| Library | Returned v1 state, revision, local titles, cached derived statistics that can be rebuilt |
| Assets | Installed snapshot, pack hashes, active version, download status |

Store media in private app files or browser-managed storage. Avoid file paths as IDs. Treat titles and ABC as untrusted text. Exclude private audio and analysis data from logs and automatic remote backups by default. Display storage usage. Support “Remove audio”, “Delete session” and “Erase all local data” separately. Remove derivatives, archive records and caches with their parent. Removing audio may retain explicitly saved notes and analysis. Deleting a session recomputes learning counts and preserves explicit repertoire choices. Browser storage can be evicted, so surface export before relying on long-term retention.

Keep an in-progress recording recoverable in chunks. On an interruption or sample-rate change, finish the valid segment and mark a discontinuity. Never splice missing audio silently. Foreground-only capture is the release default. On web, warn on tab close and handle permission revocation and storage exhaustion. A lost worker can restart from saved media. With no saved media tell the user that analysis cannot be resumed. Limit live jobs to one per client. Offer to keep recording without live suggestions if the worker queue falls behind.

## 5. Acceptance checklist

These are proposed product gates. The [validation report](../portable/validation.md) separates verified results from targets.

1. With networking disabled after installation, import the supplied set. Show Exercise 2 at +3 and Exercise 11 at −4, each AABB. Jump to A3 twice in the first tune. Switch speeds and return to original audio without losing the selection.
2. With no packs installed, import the same file. Get independent timed events and playable audio. With recognition alone offer suggestions with missing-template explanations. With a corrupt pack retain the previous version and offer retry.
3. Save a bookmark, replace the middle of a suggested range with a new title, undo, redo, restart and verify the original result and the corrected timeline. Rerunning analysis must preserve user decisions.
4. Save the example, search for the generated phrase and audition the match at +2. Mark the first tune “Can join”. Confirm that learning the second would complete one set. Delete the session and verify its disappearance from personal search and all counts.
5. Exercise silence, speech, a sub-second clip, a tune absent from the catalogue, a nonstandard key, a medley and overlapping instruments. Do not force a title. No-match, permission denial, decoding failure and low storage need distinct recovery actions.
6. Verify VoiceOver, TalkBack, keyboard-only web operation, text scaling, high contrast, non-colour status cues and one-handed Mark and Stop. Verify zero audio-bearing requests with a network trace. Test on hardware with interruptions, route changes, low storage and long sessions.

Frontend teams own views, accessibility, microphone/file adapters, playback, permissions and durable local transactions. The shared engine owns inference, matching, timeline editing, practice DSP, exports and learning rules. Distribution owners provision approved data packs and notices. The [browser preview](web.md) implements a subset of this specification. Use the acceptance tests above for production readiness.
