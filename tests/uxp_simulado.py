"""Run against the local plugin in simulated UXP, using Chrome and Python Playwright."""
from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright, expect

TESTS = Path(__file__).resolve().parent
PLUGIN = Path(os.environ.get("DYNAMIC_TIME_PLUGIN", TESTS.parent / "plugin")).resolve()
ORIGIN = "http://dynamic-time.test/"
RESOURCES = {
    "index.html": "text/html",
    "main.js": "text/javascript",
    "styles.css": "text/css",
    "assets/logo.svg": "image/svg+xml",
    "assets/hourglass.svg": "image/svg+xml",
}

def script(name):
    return (TESTS / name).read_text(encoding="utf-8-sig")

def open_panel(browser):
    context = browser.new_context(viewport={"width": 820, "height": 560}, timezone_id="UTC")
    context.add_init_script(script=script("sim-uxp.js") + "\n" + script("sim-play.js"))

    def route(request):
        name = request.request.url.removeprefix(ORIGIN)
        if name in RESOURCES:
            request.fulfill(path=PLUGIN / name, content_type=RESOURCES[name] + "; charset=utf-8")
        else:
            request.abort()

    context.route("**/*", route)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(ORIGIN + "index.html")
    page.evaluate("sim.boot()")
    return context, page, errors

def color(node):
    return node.evaluate("element => getComputedStyle(element).color")

def test_layout(browser):
    context, page, errors = open_panel(browser)
    try:
        click_menu = page.get_by_role("button", name="Mais ações")
        for dims in [(486,105), (454,57), (419,59), (600,48), (220,60), (110,36), (200,160), (360,300)]:
            page.evaluate("async ([w,h])=>{sim.size(w,h);await sim.frame();sim.positions(w,h)}", dims)
            if dims != (419,59):
                continue
            click_menu.click()
            assert page.evaluate("getComputedStyle(document.activeElement).outlineStyle") == "none"
            page.keyboard.press("End")
            setting = page.get_by_role("menuitemcheckbox", name="Retomar ao dar play")
            status = setting.locator(".dt-setting-state")
            expect(setting).to_be_focused()
            assert setting.evaluate("x => getComputedStyle(x).outlineColor") == "rgb(95, 211, 141)"
            assert color(status) == "rgb(185, 183, 190)"
            page.keyboard.press("Space")
            expect(setting).to_have_attribute("aria-checked", "true")
            assert color(status) == "rgb(95, 211, 141)"
            page.keyboard.press("Escape")
            expect(click_menu).to_be_focused()
        assert not errors and page.evaluate("sim.errors") == []
    finally:
        context.close()

def test_scenarios(browser):
    names = ["suspension-cenario.js", "visible-gap-cenario.js", "host-error-cenario.js",
             "host-timeout.js", "long-return.js"]
    if "--suspend-only" not in sys.argv:
        names.extend(["storage-cenario.js", "report-cenario.js", "play-cenario.js", "simulado-cenario.js"])
    if "--stress" in sys.argv:
        names.append("stress-cenario.js")
    for name in names:
        context, page, errors = open_panel(browser)
        try:
            print(name, page.evaluate(script(name)))
            if name == "play-cenario.js":
                page.reload()
                page.evaluate("sim.boot()")
                assert page.evaluate("DynamicTime.uiApi.view().resumeOnPlay")
                assert not page.evaluate("DynamicTime.uiApi.view().awaitingPlay")
            assert not errors and page.evaluate("sim.errors") == []
        finally:
            context.close()

if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True, args=["--disable-background-networking"])
        try:
            if "--suspend-only" not in sys.argv:
                test_layout(browser)
            test_scenarios(browser)
            print("Chrome", browser.version, "layout, keyboard and scenarios verified")
        finally:
            browser.close()
