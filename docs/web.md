# TuneCore browser preview

[Open the app](https://adamisntdead.github.io/tunecore/) · [Published files](https://github.com/adamisntdead/tunecore/tree/gh-pages) · [Validation](../portable/validation.md)

Use HTTPS or localhost. Try any of three synthesised examples without installing data. They use a separate three-tune practice index, so they check the workflow and give no evidence of recognition accuracy in a large catalogue.

## Listen

Choose Identify or Transcribe, then tap the microphone or upload a file. Both modes record for up to 60 minutes with the clock, sound level and current note on screen. Pause, Mark and Cancel are available throughout. Allow microphone access and keep the tab in the foreground. Import support depends on browser codecs and memory.

* **Identify** names the tune. The first suggestions come after ten seconds and the ranked list is updated as you play. It needs the reference catalogue, downloaded once. A recording made without it is kept and can be named later.
* **Transcribe** writes out what was played and engraves it as you go. It never needs the catalogue.

## Results

Every recording has three tabs, whichever mode made it.

1. **Matches** lists the candidates for each tune heard, best first, each with a word and a bar. Strong, Likely, Possible and Weak come from a model fitted to generated clips, described in [validation](../portable/validation.md). A strong match does not hide the others. With nothing convincing the closest tunes are still listed. Open a candidate to see its sheet music in the key you played, then confirm it, search for another, type a title or leave it unidentified. Several tunes played in a row become sections.
2. **Transcription** is an ABC editor beside the engraved music. Edit the text, or select a note and change its pitch, length or spelling. Key and Metre write the tune out again or move the bar lines. Play follows the notes, with either a synthesiser or the recording. Export ABC, MIDI, SVG or a printed page. A red ? marks each note the app was least sure of. Check them steps through the marks, and changing a note or pressing It’s right clears its mark. The notes, bar lines and key are a first draft to correct by ear, and unmarked notes can be wrong too.
3. **Phrases** loops passages that were played twice and lists estimated ornaments. Find in my sessions compares the 64 notes from the playing position with every other saved session in any key.

The recording can be slowed without changing its pitch, looped between two points and marked. Focus melody previews at most 30 seconds from playback and can make a mixture worse. Save explicitly. Session JSON excludes the recording.

**Tunes** searches the catalogue by any name, shows every setting as sheet music, and keeps your repertoire with suggestions for what to learn next from the sets in your sessions. **Sessions** holds what you saved. Sessions saved by earlier versions still open.

## Storage and dependencies

The worker runs Rust locally. The initial download from [FolkFriend](https://folkfriend-app-data.web.app/folkfriend-non-user-data.json) is about 34 MB. The app verifies the SHA-256 digest in [audio.mjs](../web/audio.mjs) before building a search index for 55,900 settings. The index and the sheet music for every setting are kept together in this browser. An index installed by an earlier version has no sheet music, so the app offers the download again when it is needed. The original catalogue, score templates and private test recordings are excluded from this repository's web assets. If the source changes, review its format, attribution and rights, regenerate the digest and retest before updating. An unavailable or changed source leaves independent transcription and samples usable. See [FolkFriend](https://github.com/TomWyllie/folkfriend) and [The Session data terms](https://github.com/adactio/TheSession-data/blob/main/LICENSE.md).

The service worker caches static files. The search index and sheet music use Cache Storage. IndexedDB stores saved recordings, analysis, edited notation and repertoire in this browser profile. Hosting and catalogue providers receive ordinary resource requests. No recording is posted to either provider. Storage eviction, clearing site data and private browsing can remove local work. Keep originals separately. While the microphone is on, audio is written to IndexedDB every few seconds. If the page closes before you save, Listen offers the recording again next time, up to the last few seconds. Uploaded files are not kept until you save. A phone that suspends the tab stops hearing. There is no cloud backup or cross-device sync.

## Rebuild and verify

From the repository root with Rust, Python and Chromium support available, run the following.

~~~sh
cd portable
rustup target add wasm32-unknown-unknown
bash tools/stage_web.sh
node --test tests/web_catalogue.test.mjs tests/web_evidence.test.mjs
python -m pip install playwright
python -m playwright install chromium --only-shell
python tests/site.py
python -m http.server 8080 --bind 127.0.0.1 --directory target/pages
~~~

For prebuilt SDKs, pass the matching tunecore.wasm path to the staging script. A second argument stages into another directory. site.py takes an optional browser path and an optional staged directory. The CI browser-app artifact is the staged directory. The offline Chromium test identifies all three samples with their ranked lists, confirms, edits, exports, saves and reopens one, works through its marked notes, opens a session in the earlier format, searches and deletes. With a simulated microphone it cancels, pauses, transcribes for more than 20 seconds without a catalogue and recovers a recording after the page closes. It uses no private audio or external catalogue. To check a live deployment separately, install the real catalogue, look up Kesh, import a known tune, reload offline and check search. Test microphone permission denial, interruption and recording on physical hardware before treating this as production.

Publish only the staged files, including .nojekyll, to the root of gh-pages. Bump the shell version in sw.js with changes, list any new file there, close earlier tabs and verify the deployed version and paths after the Pages job succeeds. The delivery branch holds editable sources and tests. The native SDKs are separate from this static build.
