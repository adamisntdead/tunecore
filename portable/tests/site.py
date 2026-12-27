"""Exercise the staged web app offline. Run from portable/ as site.py [BROWSER] [STAGE], where an empty BROWSER is Playwright's own."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import struct
import sys
import tempfile
import threading
import wave
from playwright.sync_api import sync_playwright

browser_path = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
stage = sys.argv[2] if len(sys.argv) > 2 else "target/pages"
names = ["The Kesh Jig", "Cooley’s Reel", "The Silver Spear"]
words = {"Strong", "Likely", "Possible", "Weak"}
engraved = ".sc-part svg .abcjs-note"

# Give the page itself access to the records, as an earlier version of the app left them.
RECORDS = """async ([mode, pairs]) => {
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open('tunecore-app-v1', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const store = db.transaction('local', mode).objectStore('local')
  const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  %s
}"""
AGE = RECORDS % """
  const user = await wait(store.get('user')), row = user.historyRows[0], now = await wait(store.get(row.id))
  const group = {...now.sections[0].candidates[0], start: 0, end: now.sections[0].end, decision: 'review', confirmed: true}
  const doc = {...now.doc, windows: now.doc.windows.map(w => ({...w, picks: w.picks.slice(0, 3)}))}
  const {id, title, date, duration, tunes} = {...row, id: 'old', title: 'From an old version'}
  await wait(store.put({id, title, date, duration, doc, blob: now.blob, groups: [group], marks: [1], sample: true, catalogue: true}, id))
  await wait(store.put({...user, historyRows: [{id, title, date, duration, tunes}, ...user.historyRows]}, 'user'))
  db.close()"""
DOUBT = RECORDS % """
  const user = await wait(store.get('user')), row = await wait(store.get(user.historyRows[0].id))
  for (const i of [2, 5]) row.scores.all.notes[i][5] = 1
  await wait(store.put(row, row.id))
  db.close()"""


@contextmanager
def app(pw, origin, seen, sound=None, **context):
    """A fresh profile that has loaded the app once and has no network from then on."""
    args = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
    if sound:
        args.append(f"--use-file-for-fake-audio-capture={sound}")
    browser = pw.chromium.launch(executable_path=browser_path, args=args)
    page = browser.new_page(viewport={"width": 390, "height": 844}, **context)
    page.set_default_timeout(60000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: seen.append(r.url))
    page.on("dialog", lambda d: d.accept())
    page.goto(origin)
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.context.set_offline(True)
    page.reload()
    yield page
    assert not errors, errors
    browser.close()


def ranked(page):
    """Every candidate shown, as (title, confidence word, bar width in per cent). A confirmed one has no bar."""
    page.wait_for_selector("li.cand")
    return page.eval_on_selector_all("li.cand", """all => all.map(li => [li.querySelector('b').textContent,
        li.querySelector('.sure b')?.textContent, parseInt(li.querySelector('.sure i i')?.style.width)])""")


def abc(page):
    page.wait_for_selector(engraved)
    return page.input_value(".sc-code textarea")


def seconds(page):
    m, s = page.inner_text("#clock").split(":")
    return 60 * int(m) + int(s)


def save(page):
    page.click("[data-act=save]")
    page.wait_for_function("document.querySelector('.saved').textContent === 'Saved on this device'")


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "The page scrolls sideways"
    assert page.evaluate("""[...document.querySelectorAll('.sc-part svg')].every(s =>
        s.getBoundingClientRect().right <= s.closest('.card, .editorcard').getBoundingClientRect().right + 1)"""), "Sheet music overflows"


def samples(page, folder):
    """Identification, confirmation, editing, export and reopening."""
    for i, name in enumerate(names):
        page.check("input[name=mode][value=identify]")
        page.click(f'[data-act="sample:{i}"]')
        found = ranked(page)
        assert found[0][0] == name and found[0][1] == "Strong", found
        assert len(found) == 3 and {t for t, _, _ in found} == set(names), found
        assert all(word in words and 5 <= bar <= 100 for _, word, bar in found), found
        assert page.inner_text("h1").strip() == name
        # Every candidate is in view on a phone. The music opens with a tap.
        assert page.locator(".candbody .sc-svg").count() == 0
        low = page.evaluate("Math.max(...[...document.querySelectorAll('.candhead')].map(b => b.getBoundingClientRect().bottom))")
        assert low <= page.evaluate("document.querySelector('nav').getBoundingClientRect().top"), low
        page.click("li.cand .candhead")
        page.wait_for_selector(".candbody .sc-svg")
        fits(page)
        page.click("[data-act=back]")
    page.click('[data-act="sample:0"]')
    page.click("li.cand .candhead")
    page.click('[data-act="pick:0:0"]')
    page.wait_for_selector(".cand .tag.good")
    page.click("#tab-notes")
    first = abc(page)
    assert "K:G" in first and "M:6/8" in first and first.count("|") >= 8, first
    fits(page)
    # Tap a note on the staff, then raise it with the keyboard's equivalent button.
    page.locator(engraved).nth(2).scroll_into_view_if_needed()
    box = page.locator(engraved).nth(2).bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_selector(".sc-on")
    page.click("[data-do=up]")
    page.wait_for_function("old => document.querySelector('.sc-code textarea').value !== old", arg=first)
    raised = abc(page)
    page.click("[data-do=undo]")
    page.wait_for_function("old => document.querySelector('.sc-code textarea').value === old", arg=first)
    page.click("[data-do=redo]")
    page.wait_for_function("old => document.querySelector('.sc-code textarea').value === old", arg=raised)
    # Other bar lines keep the correction, and one step back brings the old ones again.
    page.click('[data-do="panel:metre"]')
    page.select_option("[data-pick=metre]", "4/4")
    page.click("[data-do=rebar]")
    page.wait_for_function("document.querySelector('.sc-code textarea').value.includes('M:4/4')")
    assert "Your changes to the notes were kept" in page.inner_text(".sc-status")
    page.click(".sc-status [data-do=undo]")
    page.wait_for_function("old => document.querySelector('.sc-code textarea').value === old", arg=raised)
    # Type in the ABC itself.
    edited = raised.rstrip() + " d2 e2 |]"
    notes = page.locator(engraved).count()
    page.fill(".sc-code textarea", edited)
    page.wait_for_function("([css, n]) => document.querySelectorAll(css).length === n + 2", arg=[engraved, notes])
    edited = abc(page)
    page.click('[data-do="panel:export"]')
    for kind, ext, head in [("abc", "abc", b"X:"), ("midi", "mid", b"MThd"), ("svg", "svg", b"<svg")]:
        with page.expect_download() as job:
            page.click(f'[data-do="file:{kind}"]')
        path = Path(folder, job.value.suggested_filename)
        job.value.save_as(path)
        assert path.suffix == "." + ext and head in path.read_bytes()[:200], path
        if kind == "abc":
            assert "d2 e2" in path.read_text()
    for action, ext in [("json", "json"), ("wav", "wav")]:
        with page.expect_download() as job:
            page.click(f"[data-act={action}]")
        path = Path(folder, job.value.suggested_filename)
        job.value.save_as(path)
        assert path.suffix == "." + ext and path.stat().st_size > 1000, path
        if ext == "json":
            kept = json.loads(path.read_text())
            assert kept["sections"][0]["chosen"] and "blob" not in kept
    save(page)
    page.reload()
    page.click("#tab-notes")
    assert abc(page) == edited
    # Two notes the engine was unsure of. One is right and the other is changed.
    page.evaluate(DOUBT, ["readwrite", None])
    page.reload()
    page.click("#tab-notes")
    asks = "n => document.querySelectorAll('.sc-ask').length === n"
    page.wait_for_function(asks, arg=2)
    page.click("[data-do=doubt]")
    page.click("[data-do=sure]")
    page.wait_for_function(asks, arg=1)
    assert abc(page) == edited
    page.click("[data-do=up]")
    page.wait_for_function(asks, arg=0)
    page.click("[data-do=undo]")
    page.wait_for_function(asks, arg=1)
    assert abc(page) == edited
    save(page)
    page.reload()
    page.click("#tab-notes")
    page.wait_for_function(asks, arg=1)
    page.click("#tab-matches")
    assert "Confirmed" in page.inner_text("#sec-0")


def library(page):
    """An old-format record, search by sound, repertoire and deletion."""
    page.evaluate(AGE, ["readwrite", None])
    page.goto(page.url.split("#")[0] + "#sessions")
    page.reload()
    page.click('a[href="#session/old"]')
    page.wait_for_selector(".cand .tag.good")
    assert page.inner_text("h1").strip() == "From an old version"
    assert ranked(page)[0][0] == names[0]
    page.click("#tab-notes")
    assert "K:G" in abc(page)
    page.click("#tab-phrases")
    page.click("[data-act=archive]")
    page.click('[data-act^="audition:"]')
    page.wait_for_function("document.querySelector('#preview').currentTime > 0")
    assert names[0] in page.inner_text("dialog")
    page.click("dialog [data-act=close]")
    page.click("[data-act=delete]")
    page.wait_for_function("location.hash === '#sessions'")
    page.wait_for_function("!document.querySelector('a[href=\"#session/old\"]')")
    assert page.locator('a[href^="#session/"]').count() == 1


def recording(page):
    """The microphone, with no catalogue on the device at any point."""
    assert page.evaluate("navigator.onLine") is False
    page.check("input[name=mode][value=transcribe]")
    # Backing out leaves nothing behind.
    page.click("[data-act=record]")
    page.wait_for_selector("#stop")
    page.click("[data-act=cancel]")
    page.wait_for_selector("[data-act=record]")
    page.reload()
    page.wait_for_selector("[data-act=record]")
    assert page.locator('[data-act^="recover:"]').count() == 0
    # Well past the sixteen seconds at which the first version stopped.
    page.click("[data-act=record]")
    page.wait_for_selector("#sheet .sc-svg")
    page.click("[data-act=bookmark]")
    page.click("[data-act=pause]")
    page.wait_for_selector(".paused")
    held = seconds(page)
    page.wait_for_timeout(1500)
    assert seconds(page) - held <= 1
    page.click("[data-act=pause]")
    page.wait_for_function("document.querySelector('#clock').textContent >= '0:22'")
    page.click("#stop")
    text = abc(page)
    assert "K:G" in text and "M:6/8" in text, text
    assert "catalogue" not in page.inner_text(".stage, .editorcard").lower()
    assert page.evaluate("document.querySelector('audio').duration") > 20
    fits(page)
    save(page)
    # Naming it later is the only thing that needs the catalogue. Without a network it says so.
    page.click("[data-act=which]")
    page.click("#panel [data-act=install]")
    page.wait_for_selector("#panel .offer .bad")
    assert "offline" in page.inner_text("#panel .offer")
    page.click("[data-act=back]")
    # A page that disappears in the middle of a take gives it back.
    page.goto(page.url.split("#")[0])
    page.check("input[name=mode][value=transcribe]")
    page.click("[data-act=record]")
    page.wait_for_function("document.querySelector('#clock')?.textContent >= '0:07'")
    page.reload()
    page.click('[data-act^="recover:"]')
    abc(page)
    assert page.evaluate("document.querySelector('audio').duration") > 4
    save(page)
    page.reload()
    page.click("[data-act=back]")
    page.wait_for_selector('a[href^="#session/"]')
    assert page.locator('a[href^="#session/"]').count() == 2


def tune(page, path):
    """Write the first practice melody to a file for the fake microphone, which loops it."""
    pcm = page.evaluate("import('./melodies.mjs').then(m => Array.from(m.demo(0), x => Math.round(x * 32767)))")
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(12000)
        out.writeframes(struct.pack("<%dh" % len(pcm), *map(int, pcm)))


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=stage)) as server, \
        sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin, seen = "http://127.0.0.1:%s/" % server.server_port, []
    with app(pw, origin, seen, permissions=["microphone"]) as page:
        samples(page, folder)
        library(page)
        tune(page, Path(folder, "tune.wav"))
    with app(pw, origin, seen, Path(folder, "tune.wav"), permissions=["microphone"]) as page:
        recording(page)
    server.shutdown()
    away = {u for u in seen if not u.startswith((origin, "blob:", "data:"))}
    assert away <= {"https://folkfriend-app-data.web.app/folkfriend-non-user-data.json"}, away
print("Offline browser app passed")
