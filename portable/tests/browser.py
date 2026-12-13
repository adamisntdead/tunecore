"""Real module Worker in Chromium. Route only allowlisted test resources, on loopback."""
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

fixture = Path(sys.argv[1])
files = {
    "/worker.mjs": Path("bindings/web/worker.mjs"),
    "/engine.mjs": Path("bindings/web/engine.mjs"),
    "/engine.wasm": Path("target/wasm32-unknown-unknown/release/tunecore.wasm"),
    "/index.tcd": fixture / "index.tcd",
    "/index.tcs": fixture / "index.tcs",
    "/set.raw": fixture / "set.raw",
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/" and self.path not in files:
            self.send_error(404)
            return
        body = b"" if self.path == "/" else files[self.path].read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if self.path.endswith(".mjs")
                         else "text/plain" if self.path == "/" else "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=sys.argv[2] if len(sys.argv)>2 else None)
    tab = browser.new_page()
    tab.goto("http://127.0.0.1:%s/" % server.server_port)
    result = tab.evaluate("""async () => {
        const w = new Worker('/worker.mjs',{type:'module'});
        let id = 0;
        const read = async path => (await fetch(path)).arrayBuffer();
        const call = (op, payload, args={}) => new Promise((ok,fail) => {
            const timer = setTimeout(()=>fail(Error(op+' timeout')),120000);
            w.onerror = e=>fail(Error(e.message));
            w.onmessage = ({data})=>{
                clearTimeout(timer);
                if(data.id!==id || data.error)fail(Error(data.error??'id'));
                else ok(data.result);
            };
            w.postMessage({id:++id,request:{op,...args},payload},payload?[payload]:[]);
        });
        await call('init',await read('/engine.wasm'));
        await call('load',await read('/index.tcd'));
        await call('scores',await read('/index.tcs'));
        await call('start');
        const pcm=await read('/set.raw');
        for(let i=0;i<pcm.byteLength;i+=32000)await call('push',pcm.slice(i,i+32000));
        const d=await call('finish');
        const midi=await call('midi',null,{events:d.events});
        await call('close');
        w.terminate();
        return [d.groups.map(g=>[g.tid,g.shift,g.decision]),d.events.length,
                new TextDecoder().decode(midi.slice(0,4))];
    }""")
    print(result)
    assert result == [[["2",3,"supported"],["11",-4,"supported"]],384,"MThd"]
    browser.close()
    server.shutdown()
