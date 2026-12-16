import json
import mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys
import os

root=Path(__file__).parent
work=root.parent
base=Path(os.environ.get("DYNAMIC_TIME_PLUGIN",root.parent/"plugin"))
original=Path(os.environ.get("DYNAMIC_TIME_BASELINE",base))
init=root/"sim-uxp.js"

def make(browser,files=base):
    ctx=browser.new_context(viewport={"width":820,"height":560},timezone_id="UTC",service_workers="block")
    ctx.add_init_script(path=init)
    def serve(route):
        origin = "http://dynamic-time.test/"
        name = route.request.url.removeprefix(origin)
        if name not in {"index.html", "main.js", "styles.css", "assets/logo.svg", "assets/hourglass.svg"}:
            route.abort()
            return
        asset = files / name
        route.fulfill(path=asset,content_type=mimetypes.guess_type(asset)[0])
    ctx.route("**/*", serve)
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://dynamic-time.test/index.html")
    page.evaluate("sim.boot()")
    return page,errors

def finish(page):
    page.wait_for_load_state("networkidle")
    page.context.close()

def size(p,w,h):
    p.evaluate("async ([w,h])=>{sim.size(w,h);await sim.frame()}",[w,h])

def draw_compare(browser):
    try:
        from PIL import Image,ImageChops
    except ImportError:
        return None
    import io
    out={}
    pages=[make(browser,files)[0] for files in (original,base)]
    for state in ("aguardando","contando","pausado"):
        for page in pages:
            if state=="contando":
                page.evaluate("""()=>{sim.action('Iniciar');DynamicTime.uiApi.adjustApply('adicionar','1','23');DynamicTime.app.panel.render()}""")
            if state=="pausado":page.evaluate("sim.action('Pausar')")
            page.evaluate("document.activeElement.blur()")
        for w,h in [(486,105),(600,48),(400,70),(300,60),(220,60),(200,160),(260,200),(220,220),(360,300),(110,30)]:
            shots=[]
            for page in pages:
                size(page,w,h)
                shots.append(Image.open(io.BytesIO(page.screenshot(clip={"x":0,"y":0,"width":w,"height":h}))).convert("RGB"))
            diff=ImageChops.difference(*shots)
            n=sum(pixel != (0,0,0) for pixel in getattr(diff, "get_flattened_data", diff.getdata)())
            out[f"{state} {w}x{h}"]=round(n/(w*h)*100,2)
    for page in pages:
        finish(page)
    return out

def layout_tests(p):
    sizes=[(486,105),(600,48),(400,70),(300,60),(220,60),(110,30),(110,36),(160,50),
       (189,129),(189,130),(110,129),(110,130),(150,160),(170,160),(180,160),(190,130),
       (200,160),(260,200),(199,220),(200,220),(220,219),(220,220),(259,220),(260,220),
       (359,83),(360,83),(439,84),(440,84),(280,129),(279,130),(280,130),(360,300),(243,52)]
    for w,h in sizes:
        size(p,w,h)
        p.evaluate("""([w,h])=>{
          const panel=document.querySelector('.dt'), parent=panel.getBoundingClientRect();
          for (const sel of ['.dt-time-value','.dt-main-btn','.dt-icon-btn']) {
            for(const e of panel.querySelectorAll(sel)){
              if(!e.getClientRects().length)continue;
              const r=e.getBoundingClientRect();
              if(r.left<parent.left-.1||r.right>parent.right+.1||r.top<parent.top-.1||r.bottom>parent.bottom+.1)
                throw Error(sel + ' out at '+[w,h]+' '+JSON.stringify(r));
            }
          }
          if (panel.scrollWidth>panel.clientWidth) throw Error("Overflow at "+[w,h]);
        }""",[w,h])
    for w,h in [(110,130),(150,160),(170,160),(200,160),(220,60),(600,48),(486,105),(360,300)]:
        size(p,w,h)
        trigger=p.get_by_role("button",name="Mais ações")
        trigger.click()
        menu=p.get_by_role("menu")
        box=menu.bounding_box()
        assert box and box["x"]>=0 and box["x"]+box["width"]<=w+.1,(w,h,box)
        menu.get_by_role("menuitem",name="Ver relatório").click()
        p.get_by_role("button",name="Fechar").click()
        expect(trigger).to_be_focused()
    print(f"layout: {len(sizes)} geometrias, menu/relatório em 8",flush=True)

def keyboard(p,w,h):
    size(p,w,h)
    trigger=p.get_by_role("button",name="Mais ações")
    trigger.focus()
    p.keyboard.press("Enter")
    menu=p.get_by_role("menu")
    items=menu.get_by_role("menuitem")
    expect(items.first).to_be_focused()
    assert items.count()==4
    p.keyboard.press("ArrowDown")
    expect(items.nth(1)).to_be_focused()
    expect(items.nth(1)).to_have_attribute("aria-disabled","true")
    p.keyboard.press("Enter")
    expect(menu).to_be_visible()
    p.keyboard.press("End")
    expect(items.last).to_be_focused()
    p.keyboard.press("ArrowDown")
    expect(items.first).to_be_focused()
    p.keyboard.press("ArrowUp")
    expect(items.last).to_be_focused()
    p.keyboard.press("Home")
    expect(items.first).to_be_focused()
    p.keyboard.press("Escape")
    expect(menu).to_be_hidden()
    expect(trigger).to_be_focused()
    p.keyboard.press("ArrowUp")
    expect(items.last).to_be_focused()
    p.keyboard.press("Tab")
    expect(menu).to_be_hidden()
    trigger.focus()
    p.keyboard.press("Space")
    expect(items.first).to_be_focused()
    p.keyboard.press("Enter")
    hours=p.get_by_role("textbox",name="Horas")
    mins=p.get_by_role("textbox",name="Minutos")
    expect(hours).to_be_focused()
    expect(p.locator(".dt-input-box.focus input")).to_have_attribute("aria-label","Horas")
    p.keyboard.press("Tab")
    expect(mins).to_be_focused()
    expect(p.locator(".dt-input-box.focus input")).to_have_attribute("aria-label","Minutos")
    p.keyboard.press("Tab")
    expect(p.locator(".dt-input-box.focus input")).to_have_count(0)
    p.get_by_role("button",name="Cancelar",exact=True).press("Enter")
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    items.first.press("Enter")
    expect(hours).to_be_focused()
    p.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    print("teclado e foco",w,h,flush=True)

def warning(p):
    p.evaluate("sim.action('Iniciar')")
    for w,h in [(110,30),(110,36),(400,70),(300,60),(486,105),(220,300),(360,300)]:
        size(p,w,h)
        marker=p.locator(".dt-save-mark")
        expect(marker).to_be_hidden()
        p.evaluate("""()=>{
          window.warningObserver?.disconnect();
          DynamicTime.app.persistence.lastError=Error('simulated');
          DynamicTime.app.panel.update();
          window.warningChanges=0;
          window.warningObserver=new MutationObserver(list=>warningChanges+=list.length);
          warningObserver.observe(document.querySelector('.dt-save-status'), {childList:true,subtree:true,characterData:true});
          DynamicTime.app.panel.update();
          DynamicTime.app.panel.update();
        }""")
        expect(p.locator(".dt-save-status")).to_have_text("Falha ao salvar")
        assert p.evaluate("warningChanges")==0
        timer=p.locator(".dt-time-value").bounding_box()
        assert timer["x"]+timer["width"]<=w+.1
        if h<220 or w<260:
            expect(marker).to_be_visible()
            r=marker.bounding_box()
            assert r["x"]>=0 and r["x"]+r["width"]<=timer["x"]+.1
        else:expect(p.locator(".dt-foot-txt")).to_have_text("Falha ao salvar")
        p.evaluate("DynamicTime.app.persistence.lastError=null; DynamicTime.app.panel.update()")
        expect(marker).to_be_hidden()
        expect(p.locator(".dt-save-status")).to_have_text("")
    print("aviso: 7 geometrias, recuperação e sem anúncios duplicados",flush=True)

def text_scale(p):
    size(p,486,105)
    p.evaluate("""()=>{sim.action('Iniciar'); DynamicTime.uiApi.adjustApply('adicionar','1','23');DynamicTime.app.panel.render()}""")
    p.get_by_role("button",name="Mais ações").click()
    p.evaluate("""()=>{
      const all=[...document.querySelectorAll('.dt,.dt *')];
      const before=all.map(e=>parseFloat(getComputedStyle(e).fontSize));
      all.forEach((e,i)=>{ if(e instanceof HTMLElement)e.style.fontSize=before[i]*2+'px' });
    }""")
    p.evaluate("sim.frame()")
    info=p.evaluate("""()=>[...document.querySelectorAll(".dt-chip,.dt-menu-item,.dt-time-value")].map(e=>{
      const r=e.getBoundingClientRect();
      return [e.textContent,r.x,r.y,e.clientWidth,e.clientHeight,e.scrollWidth,e.scrollHeight];
    })""")
    p.screenshot(path=str(Path(os.environ.get("DYNAMIC_TIME_EVIDENCE",root))/"text-scale.png"),clip={"x":0,"y":0,"width":486,"height":105})
    print("texto 200%:",info,flush=True)
    assert info[0][0]=="Contando" and info[0][4]<45, info[0]
    for name,x,y,w,h,sw,sh in info:
        assert sw<=w+1 and sh<=h+1,(name,w,h,sw,sh)
    p.get_by_role("menuitem",name="Exportar relatório").scroll_into_view_if_needed()
    expect(p.get_by_role("menuitem",name="Exportar relatório")).to_be_in_viewport()


def incident(p, name):
    if name == "projeto":
        p.evaluate("""async () => {
          const { app, uiApi } = DynamicTime;
          sim.action("Iniciar");
          await sim.tick(10000);
          const projectApi = app.bridge.ppro.Project;
          const read = projectApi.getActiveProject;
          projectApi.getActiveProject = async () => { throw new Error("leitura temporariamente indisponível"); };
          await sim.callbacks.get(3000)();
          sim.counter("contando", 10000);
          await sim.tick(2000);
          projectApi.getActiveProject = read;
          await sim.callbacks.get(3000)();
          sim.counter("contando", 12000);
          await sim.project(null);
          sim.counter("sem_projeto", 0);
        }""")
        trigger=p.get_by_role("button",name="Mais ações")
        p.evaluate("sim.project('A')")
        size(p,220,60)
        trigger.click()
        p.get_by_role("menuitem",name="Ver relatório").click()
        expect(p.get_by_role("button",name="Fechar")).to_be_focused()
        p.evaluate("sim.project('B')")
        expect(trigger).to_be_focused()
    elif name in ("exportacao", "exportacao_reaberta", "exportacao_corrida"):

        p.evaluate("""() => {
          window.exportsStarted = 0;
          DynamicTime.uiApi.exportCsv = () => {
            window.exportsStarted++;
            return new Promise(resolve => { window.finishExport = resolve; });
          };
        }""")
        trigger=p.get_by_role("button",name="Mais ações")
        trigger.click()
        p.get_by_role("menuitem",name="Exportar relatório").click()
        save=p.get_by_role("button",name="Salvar CSV")
        save.click()
        # Actuate again even if the accessibility layer now marks it as unavailable.
        if name != "exportacao_corrida":
            p.evaluate("""() => [...document.querySelectorAll('.dt-btn')].find(el=>el.textContent.startsWith('Salvar CSV')).click()""")
            assert p.evaluate("exportsStarted")==1, "um clique/tecla adicional iniciou outra exportação"
        p.get_by_role("button",name="Fechar").click()
        trigger.click()
        if name == "exportacao_reaberta":
            p.get_by_role("menuitem",name="Exportar relatório").click()
            title="Exportar relatório"
            expect(p.get_by_role("button",name="Salvar CSV")).to_have_attribute("aria-disabled","true")
        else:
            p.get_by_role("menuitem",name="Ver relatório").click()
            title="Relatório do projeto"
        expect(p.locator(".dt-card-title")).to_have_text(title)
        p.evaluate("finishExport({ok:true})")
        expect(p.locator(".dt-card-title")).to_have_text(title)
        if name == "exportacao_reaberta":
            expect(p.get_by_role("button",name="Salvar CSV")).to_have_attribute("aria-disabled","false")
        expect(p.get_by_role("button",name="Fechar")).to_be_focused()
        p.get_by_role("button",name="Fechar").click()
        expect(p.locator(".dt-toast")).to_contain_text("Relatório salvo")
    elif name == "descarregar":
        p.evaluate("""async () => {
          sim.action("Iniciar");
          await sim.tick(10000);
          const app = DynamicTime.app;
          sim.assert(app.timers.length, 2, "timers before teardown");
          await sim.entrypoints.plugin.destroy();
          sim.assert(app.timers.length, 0, "timers after teardown");
          sim.assert(app.persistence.timer, null, "save timer after teardown");
          sim.assert(app.panel._unwatch, null, "resize observer disconnected");
          const saved=sim.checkpoint().projects[app.counter.key];
          sim.assert(Object.values(saved.days)[0].worked, 10000, "saved current work at teardown");
        }""")
    else:
        raise ValueError(name)

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=["--disable-background-networking"], **({"executable_path": os.environ["DYNAMIC_TIME_CHROME"]} if "DYNAMIC_TIME_CHROME" in os.environ else {"channel": "chrome"}))
    if len(sys.argv)>1 and sys.argv[1]=="visual":
        print("comparação visual (% de pixels diferentes):",json.dumps(draw_compare(browser),ensure_ascii=False),flush=True)
    elif len(sys.argv)>1:
        p, errors=make(browser)
        incident(p,sys.argv[1])
        assert not errors, errors
        finish(p)
        print("Regressão aprovada:",sys.argv[1])
    else:
        p,errors=make(browser)
        layout_tests(p)
        keyboard(p,486,105)
        keyboard(p,360,300)
        finish(p)
        warning_page, warning_errors=make(browser)
        warning(warning_page)
        finish(warning_page)
        text_page, text_errors=make(browser)
        text_scale(text_page)
        finish(text_page)
        assert not (errors+warning_errors+text_errors), errors+warning_errors+text_errors
