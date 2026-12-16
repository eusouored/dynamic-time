(() => {
  const callbacks = new Map();
  const events = new Map();
  const files = {
    async getEntry(name) {
      if (localStorage.getItem(name) === null) throw Error("missing " + name);
      return { name, async read() {return localStorage.getItem(name);} };
    },
    async getEntries() { return Object.keys(localStorage).map(name => ({name})); },
    async createFile(name) {
      return { async write(text) {localStorage.setItem(name, text);} };
    },
    async renameEntry(entry, name) {
      localStorage.setItem(name, localStorage.getItem(entry.name));
      localStorage.removeItem(entry.name);
    }
  };
  const root = window.sim = {
    mono: 0,
    wall: Date.UTC(2024,0,1,23,59,40),
    active: "A",
    callbacks,
    actions: 0,
    errors: [],
    async boot() {
      const host = document.createElement("div");
      host.id = "host";
      host.style.width = "486px";
      host.style.height = "105px";
      document.body.append(host);
      await DynamicTime.mountPanel(host);
      const a = DynamicTime.app;
      const push = a.log.push;
      a.log.push = function(message) {
        if (/erro|falha/i.test(message)) root.errors.push(message);
        return push.call(this,message);
      };
      a.clock.mono = () => root.mono;
      a.clock.wall = () => root.wall;
      a.counter.lastMono = root.mono;
      await root.saved();
    },
    async saved() {
      const p = DynamicTime.app.persistence;
      await p.saveNow();
      while (p.writing) await p.writing;
      if (p.lastError || p.loadFailed) throw Error("persistence error " + p.lastError);
    },
    checkpoint() { return JSON.parse(localStorage.getItem("dados.json")); },
    size(w,h) {
      const style=document.querySelector("#host").style;
      style.width=w+"px"; style.height=h+"px";
    },
    async frame() {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    },
    async tick(ms) {
      root.mono+=ms; root.wall+=ms;
      await callbacks.get(1000)();
    },
    advance(ms) { root.mono+=ms; root.wall+=ms; },
    async fireTimer(ms=1000) { await callbacks.get(ms)(); },
    visibility(hidden) {
      mock.hidden=hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    sleep() { window.dispatchEvent(new Event("sleep")); },
    awake() { window.dispatchEvent(new Event("awake")); },
    activity() {
      root.actions++;
      events.get("edit")();
    },
    async project(id) {
      root.active=id;
      await events.get("activate")();
      await callbacks.get(3000)();
      const key=DynamicTime.app.counter.key;
      if (key !== (id ? "path:c:/sim/"+id.toLowerCase()+".prproj" : null))
        throw Error("project did not activate: " + key);
    },
    assert(actual,expected,label) {
      if (actual !== expected) throw Error(label + " expected " + expected + "; got " + actual);
    },
    action(label) {
      const node=document.querySelector(".dt-main-btn");
      root.assert(node.getAttribute("aria-label"),label,"action");
      node.click();
    },
    counter(state, ms) {
      const v=DynamicTime.uiApi.view();
      root.assert(v.state,state,"state");
      root.assert(v.total,ms,"counter");
    },
    positions(w,h) {
      const qs=s=>document.querySelector(s);
      const scope=qs(".dt");
      const visible=el=>el.getClientRects().length>0;
      const inside=el=>{
        const scopeRect=scope.getBoundingClientRect(), r=el.getBoundingClientRect();
        return r.width>0 && r.height>0 && r.left>=scopeRect.left && r.top>=scopeRect.top &&
          r.right<=scopeRect.right+0.1 && r.bottom<=scopeRect.bottom+0.1;
      };
      const minimal=h<42 || (w<190 && h<130);
      root.assert(scope.classList.contains("so-tempo"),minimal,"mode "+w+"x"+h);
      root.assert(inside(qs(".dt-time-value")),true,"timer "+w+"x"+h);
      for (const item of [qs(".dt-main-btn"),qs('[aria-label="Mais ações"]')]) {
        root.assert(visible(item),!minimal,"control visibility "+w+"x"+h);
        if (!minimal) root.assert(inside(item),true,"control bounds "+w+"x"+h);
      }
      root.assert(document.querySelectorAll(".dt-time-value").length,1,"one timer");
      root.assert(document.querySelectorAll(".dt-main-btn").length,1,"one action");
    }
  };
  window.addEventListener("error", event => root.errors.push(event.message));
  window.addEventListener("unhandledrejection", event => root.errors.push(String(event.reason)));
  window.setInterval=(fn,ms)=>{callbacks.set(ms,fn); return ms;};
  Date.now=()=>root.wall;
  window.require = module => {
    if (module === "uxp") return {
      versions:{plugin:"1.0.0"},
      entrypoints:{setup(config){root.entrypoints=config;}},
      storage:{localFileSystem:{async getDataFolder(){return files;}}}
    };
    if (module === "premierepro") return {
      Project:{async getActiveProject(){
        if (window.mock && window.mock.failActive) throw Error("injected host query failure");
        return root.active ? {path:"C:/sim/"+root.active+".prproj", guid:root.active, name:"Projeto "+root.active} : null;
      }},
      EventManager:{addGlobalEventListener(event,fn){events.set(event,fn);}},
      Constants:{ProjectEvent:{ACTIVATED:"activate"},OperationCompleteEvent:{EDIT:"edit"}}
    };
    throw Error("unsupported " + module);
  };
})();
