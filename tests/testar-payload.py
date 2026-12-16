from hashlib import sha256
from pathlib import Path
import json
import mimetypes
import sys
from time import perf_counter
import os
from playwright.sync_api import sync_playwright

work = Path(__file__).resolve().parent
site = Path(os.environ.get("DYNAMIC_TIME_PLUGIN", work.parent / "plugin"))
print("SHA-256 do bundle:", sha256((site / "main.js").read_bytes()).hexdigest(), flush=True)

def run(mode):
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-background-networking"], **({"executable_path": os.environ["DYNAMIC_TIME_CHROME"]} if "DYNAMIC_TIME_CHROME" in os.environ else {"channel": "chrome"}))
        context = browser.new_context(viewport={"width": 800, "height": 580}, timezone_id="UTC", service_workers="block")
        context.add_init_script(path=work / "sim-uxp.js")
        hits = []
        def serve(route):
            origin = "http://dynamic-time.test/"
            name = route.request.url.removeprefix(origin)
            if name not in {"index.html", "main.js", "styles.css", "assets/logo.svg", "assets/hourglass.svg"}:
                route.abort()
                return
            path = site / name
            hits.append(name)
            route.fulfill(path=path, content_type=mimetypes.guess_type(path)[0])
        context.route("**/*", serve)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("http://dynamic-time.test/index.html")
        page.evaluate("sim.boot()")
        assert "main.js" in hits and "styles.css" in hits
        cdp = context.new_cdp_session(page)
        def snapshot():
            cdp.send("HeapProfiler.collectGarbage")
            return {
                **cdp.send("Memory.getDOMCounters"),
                "heapUsedBytes": cdp.send("Runtime.getHeapUsage")["usedSize"]
            }

        started = perf_counter()
        scenario = (work / (mode + "-cenario.js")).read_text(encoding="utf-8-sig")
        if mode == "stress":
            page.evaluate("document.querySelector('.dt-time-value').getBoundingClientRect()")
            before = snapshot()
            page.evaluate("window.stressPhase = 'resize'")
            print("resize puro", json.dumps(page.evaluate(scenario)), flush=True)
            warm = snapshot()
            print("resize puro repetido", json.dumps(page.evaluate(scenario)), flush=True)
            after = snapshot()
            page.evaluate("delete window.stressPhase")
            print("memória resize puro", json.dumps({"before": before, "afterFirst": warm, "afterSecond": after}), flush=True)
        result = page.evaluate(scenario)
        print(mode, json.dumps(result, ensure_ascii=False), flush=True)

        diagnostics = page.evaluate("({errors:sim.errors, bridgeErrors:DynamicTime.app.bridge.diag.errors})")
        assert diagnostics == {"errors": [], "bridgeErrors": 0}, diagnostics
        print("diagnóstico antes de recarregar:", diagnostics, flush=True)
        # Reload the original bytes and let the plugin read the simulated UXP data again.
        saved = page.evaluate("sim.checkpoint().projects")
        page.reload()
        page.evaluate("sim.boot()")
        assert page.evaluate("DynamicTime.app.counter.data.projects") == saved
        info = page.evaluate("""() => {
            const {app,uiApi}=DynamicTime;
            return {projects:Object.keys(app.counter.data.projects).length, current:uiApi.view().total,
                loaded:app.log.some(x=>x.includes("dados carregados de dados.json")),
                warnings:app.log.filter(x=>/erro|falha/i.test(x)), bridgeErrors:app.bridge.diag.errors};
        }""")
        assert info["loaded"] and not info["warnings"] and not info["bridgeErrors"], info
        assert not errors, errors
        print("reload", json.dumps(info, ensure_ascii=False), flush=True)
        print("segundos reais:", round(perf_counter()-started,2), flush=True)
        page.wait_for_load_state("networkidle")
        context.close()

run(sys.argv[1])
