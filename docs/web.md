# TuneCore browser preview

[Open the app](https://adamisntdead.github.io/tunecore/) · [Published files](https://github.com/adamisntdead/tunecore/tree/gh-pages) · [Validation](../portable/validation.md)

Use HTTPS or localhost. Try any of three synthesised examples without installing data. They use a separate three-tune practice index, so they check the workflow and give no evidence of recognition accuracy in a large catalogue.

## Using real recordings

1. Tap the microphone, Record a set or Upload audio. Install the optional reference catalogue or choose transcription only. For live audio, allow microphone access and keep the tab in the foreground.
2. Play for at least ten seconds. Quick listening stops at 16 seconds. Set recording lasts up to ten minutes. Mark adds a bookmark. Live suggestions are provisional. Import support depends on browser codecs and memory.
3. Review each match, confirm a candidate, supply a title or leave it unidentified. Save explicitly. Use Tunes to manage repertoire and Learn for suggestions from confirmed sessions.
4. Scrub to a phrase, then use Find in my sessions. The first 64 events from that position are compared against other saved sessions in every key. Audition the hits. Shift describes how much higher or lower the saved melody is.
5. Export MIDI, draft ABC or JSON. JSON excludes the recording. Focus melody previews at most 30 seconds from playback and can make a mixture worse. Ornament markers and note boundaries are estimates.

## Storage and dependencies

The worker runs Rust locally. The initial download from [FolkFriend](https://folkfriend-app-data.web.app/folkfriend-non-user-data.json) is about 34 MB. The app verifies the SHA-256 digest in [audio.mjs](../web/audio.mjs) before building a search index for 55,900 settings. The original catalogue, score templates and private test recordings are excluded from this repository's web assets. If the source changes, review its format, attribution and rights, regenerate the digest and retest before updating. An unavailable or changed source leaves independent transcription and samples usable. See [FolkFriend](https://github.com/TomWyllie/folkfriend) and [The Session data terms](https://github.com/adactio/TheSession-data/blob/main/LICENSE.md).

The service worker caches static files. The search index uses Cache Storage. IndexedDB stores explicitly saved recordings, analysis and repertoire in this browser profile. Hosting and catalogue providers receive ordinary resource requests. No recording is posted to either provider. Storage eviction, clearing site data and private browsing can remove local work. Keep originals separately. Live audio is held in memory until saved. Interruptions and background suspension may lose unsaved work. This preview lacks crash recovery, cloud backup and cross-device sync.

## Rebuild and verify

From the repository root with Rust, Python and Chromium support available, run the following.

~~~sh
cd portable
rustup target add wasm32-unknown-unknown
bash tools/stage_web.sh
python -m pip install playwright
python -m playwright install chromium --only-shell
python tests/site.py
python -m http.server 8080 --bind 127.0.0.1 --directory target/pages
~~~

For prebuilt SDKs, pass the matching tunecore.wasm path to the staging script. The CI browser-app artifact is the staged directory. The offline Chromium test checks all three sample recognitions, manual confirmation, saving, archive search, exports and simulated recording. It uses no private audio or external catalogue. To check a live deployment separately, install the real catalogue, look up Kesh, import a known tune, reload offline and check search. Test microphone permission denial, interruption and recording on physical hardware before treating this as production.

Publish only the staged files, including .nojekyll, to the root of gh-pages. Bump the shell version in sw.js with changes, close earlier tabs and verify the deployed version and paths after the Pages job succeeds. The delivery branch holds editable sources and tests. The native SDKs are separate from this static build.
