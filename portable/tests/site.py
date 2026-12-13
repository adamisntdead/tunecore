"""Exercise the actual Pages bundle without contacting external services."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import sys
import threading
from playwright.sync_api import sync_playwright

handler = partial(SimpleHTTPRequestHandler, directory="target/pages")
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(
        executable_path=sys.argv[1] if len(sys.argv) > 1 else None,
        args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    origin = "http://127.0.0.1:%s/" % server.server_port
    page.goto(origin)
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    page.context.set_offline(True)
    page.reload()
    for i, name in enumerate(["The Kesh Jig", "Cooley’s Reel", "The Silver Spear"]):
        page.click(f'[data-act=sample{i}]')
        page.wait_for_selector("audio")
        assert page.inner_text("h1") == name
        assert name in page.inner_text(".match")
        if i == 0:
            page.click('[data-act="edit:0"]')
            page.click('[data-act="pick:0"]')
            page.click('[data-act=save]')
            page.wait_for_selector('[data-act=delete]')
            for action, ext in [("midi", "mid"), ("abc", "abc"), ("json", "json")]:
                with page.expect_download() as job:
                    page.click(f'[data-act={action}]')
                assert job.value.suggested_filename.endswith("." + ext)
                assert job.value.path().stat().st_size > 32
        page.click('[data-act=return]')
    page.reload()
    page.click('[data-act=sample0]')
    page.click('[data-act=archive]')
    page.click('[data-act^="audition:"]')
    page.wait_for_selector("#preview")
    assert "The Kesh Jig" in page.inner_text("dialog")
    page.click('[data-act=close]')
    page.click('[data-act=return]')
    for stop in ["cancel", "stop"]:
        page.click('[data-act=record]')
        page.click('[data-act=skip]')
        page.wait_for_selector(".live")
        if stop == "stop":
            page.wait_for_function("document.querySelector('#subtitle').textContent.startsWith('0:02')")
        page.click(f'[data-act={stop}]')
    page.wait_for_selector("audio")
    assert "Transcription only" in page.inner_text("main")
    assert not errors, errors
    browser.close()
    print("Offline browser app passed")
