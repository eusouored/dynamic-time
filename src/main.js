  // src/main.js
  var require_main = __commonJS({
    "src/main.js"(exports, module) {
      var { createClock, MS_SECOND } = require_time();
      var { Counter, S } = require_counter();
      var identity = require_identity();
      var adjustments = require_adjustments();
      var { buildReport } = require_report();
      var { buildCsv, suggestedFileName } = require_csv();
      var { Persistence, uxpFolderAdapter } = require_persistence();
      var { PremiereBridge } = require_premiere();
      var { Panel } = require_panel();
      var TICK_MS = MS_SECOND;
      var PROJECT_POLL_MS = 3e3;
      var IDLE_MS = 3e4;
      var app = {
        clock: createClock(),
        counter: null,
        persistence: null,
        bridge: null,
        panel: null,
        booted: null,
        usingMemory: false,
        // true quando a pasta de dados não pôde ser aberta (nada é gravado em disco)
        timers: [],
        listenersAdded: false,
        version: "",
        log: []
      };
      function note(msg) {
        app.log.push((/* @__PURE__ */ new Date()).toISOString() + " " + msg);
        if (app.log.length > 200) app.log.shift();
      }
      function stopTimers() {
        for (const t of app.timers) clearInterval(t);
        app.timers = [];
      }
      function stop() {
        stopTimers();
        if (app.persistence && app.persistence.timer) {
          clearTimeout(app.persistence.timer);
          app.persistence.timer = null;
        }
      }
      async function boot() {
        if (app.booted) return app.booted;
        const run = (async () => {
          try {
            app.version = __require("uxp").versions.plugin || "";
          } catch (e) {
            app.version = "";
          }
          let adapter;
          try {
            adapter = await uxpFolderAdapter();
          } catch (e) {
            note("sem acesso \xE0 pasta de dados: " + e);
          }
          app.usingMemory = !adapter;
          app.persistence = new Persistence(adapter || memoryAdapter());
          const loaded = await app.persistence.load();
          note("dados carregados de " + (loaded.source || "(novo)"));
          app.counter = new Counter({
            data: loaded.data,
            clock: app.clock,
            idleMs: IDLE_MS,
            onChange: (why) => {
              note("estado: " + app.counter.state + " (" + why + ")");
              app.persistence.saveNow();
              render();
            },
            onCredit: () => app.persistence.saveSoon()
          });
          app.persistence.bind(() => app.counter.data);
          app.bridge = new PremiereBridge();
          app.bridge.subscribeGlobal({
            onActivity: () => app.counter.activity(),
            onProjectChange: () => refreshProject(),
            onSequenceChange: () => rewatchTracks()
          });
          const every = (fn, ms) => {
            const t = setInterval(fn, ms);
            if (t && typeof t.unref === "function") t.unref();
            app.timers.push(t);
          };
          every(onTick, TICK_MS);
          every(refreshProject, PROJECT_POLL_MS);
          if (!app.listenersAdded) {
            app.listenersAdded = true;
            try {
              window.addEventListener("sleep", () => {
                app.counter.sleep();
                app.persistence.saveNow();
              });
              window.addEventListener("awake", () => app.counter.flush());
            } catch (e) {
            }
          }
          await refreshProject();
        })();
        app.booted = run;
        run.catch((e) => {
          note("falha ao iniciar: " + e);
          stopTimers();
          if (app.booted === run) app.booted = null;
        });
        return run;
      }
      var polling = false;
      async function onTick() {
        try {
          const c = app.counter;
          if (!c) return;
          c.tick();
          if (!polling && [S.CONTANDO, S.INATIVO, S.FOCO].includes(c.state) && currentProject) {
            polling = true;
            const key = c.key;
            try {
              if (await app.bridge.playheadMoved(currentProject) && c.key === key) c.activity();
            } finally {
              polling = false;
            }
          } else if (c.state === S.MANUAL || c.state === S.AGUARDANDO) {
            app.bridge.resetPlayhead();
          }
          if (app.panel) app.panel.update();
        } catch (e) {
          note("erro no tick: " + e);
        }
      }
      var currentProject = null;
      var refreshing = false;
      var refreshAgain = false;
      async function refreshProject() {
        if (refreshing) {
          refreshAgain = true;
          return;
        }
        refreshing = true;
        try {
          do {
            refreshAgain = false;
            try {
              await refreshOnce();
            } catch (e) {
              note("erro ao atualizar projeto: " + e);
            }
          } while (refreshAgain);
        } finally {
          refreshing = false;
        }
      }
      async function refreshOnce() {
        const info = await app.bridge.activeProjectInfo();
        if (info === undefined) {
          note("leitura do projeto temporariamente indisponível");
          return;
        }
        const prev = app.counter.key ? { key: app.counter.key, guid: app.counter.guid } : null;
        const resolved = identity.resolve(info, prev, app.counter.data.projects);
        const changed = resolved.key !== app.counter.key;
        currentProject = info ? info._project : null;
        if (changed) {
          note("projeto: " + (resolved.key || "nenhum") + " (" + resolved.reason + ")");
          app.counter.setProject(resolved, app.clock.wall());
          app.bridge.resetPlayhead();
          await rewatchTracks();
          app.persistence.saveNow();
          render();
        } else if (resolved.key && resolved.name && app.counter.project && app.counter.project.name !== resolved.name) {
          app.counter.project.name = resolved.name;
          app.persistence.saveSoon();
          render();
        }
      }
      async function rewatchTracks() {
        if (currentProject) await app.bridge.watchTracks(currentProject, () => app.counter.activity());
        else app.bridge.unwatchTracks();
      }
      function render() {
        if (app.panel) app.panel.render();
      }
      var uiApi = {
        get version() {
          return app.version;
        },
        view() {
          const v = app.counter.view();
          const ps = app.persistence;
          let saveWarning = null;
          if (app.usingMemory) saveWarning = "Sem salvar: modo tempor\xE1rio";
          else if (ps && ps.lastError) saveWarning = "Falha ao salvar";
          else if (ps && ps.loadFailed) saveWarning = "Falha ao ler dados salvos";
          return Object.assign({}, v, { key: app.counter.key, saveWarning });
        },
        start: () => app.counter.start(),
        pause: () => app.counter.pause(),
        resume: () => app.counter.resume(),
        adjustPreview(mode, h, m) {
          app.counter.flush();
          const p = app.counter.project;
          if (!p) return { ok: false };
          const amount = adjustments.parseAmount(h, m);
          if (!amount.ok) return { ok: false, error: "vazio" };
          return adjustments.preview(p, mode, amount.ms);
        },
        adjustApply(mode, h, m) {
          const p = app.counter.project;
          const amount = adjustments.parseAmount(h, m);
          if (!p || !amount.ok) return { ok: false };
          app.counter.flush();
          const r = adjustments.apply(p, mode, amount.ms, app.clock.wall());
          if (r.ok) {
            note("ajuste " + r.adjustment.delta);
            app.persistence.saveNow();
            return { ok: true, delta: r.adjustment.delta };
          }
          return r;
        },
        undo() {
          const p = app.counter.project;
          if (!p) return { ok: false };
          const r = adjustments.undoLast(p);
          if (r.ok) {
            note("ajuste desfeito");
            app.persistence.saveNow();
          }
          return r;
        },
        report: () => {
          app.counter.flush();
          return buildReport(app.counter.project);
        },
        csvPreview() {
          app.counter.flush();
          const lines = buildCsv(buildReport(app.counter.project)).replace(/^\uFEFF/, "").split("\r\n");
          return lines.slice(0, 5).join("\n");
        },
        async exportCsv() {
          try {
            app.counter.flush();
            const p = app.counter.project;
            if (!p) return { ok: false };
            const text = buildCsv(buildReport(p));
            const { localFileSystem } = __require("uxp").storage;
            const file = await localFileSystem.getFileForSaving(suggestedFileName(p.name), { types: ["csv"] });
            if (!file) return { ok: false, cancelled: true };
            await file.write(text);
            note("csv exportado");
            return { ok: true };
          } catch (e) {
            note("erro ao exportar: " + e);
            return { ok: false, error: String(e) };
          }
        }
      };
      function memoryAdapter() {
        const files = {};
        return {
          read: async (n) => n in files ? files[n] : null,
          write: async (n, t) => {
            files[n] = t;
          },
          rename: async (a, b) => {
            if (!(a in files)) return false;
            files[b] = files[a];
            delete files[a];
            return true;
          },
          exists: async (n) => n in files
        };
      }
      async function mountPanel(rootNode) {
        await boot();
        const host = rootNode || document.body;
        if (app.panel && host.contains && host.contains(app.panel.root)) return;
        if (app.panel) {
          if (typeof app.panel.destroy === "function") app.panel.destroy();
          if (app.panel.root.parentNode) app.panel.root.parentNode.removeChild(app.panel.root);
        }
        app.panel = new Panel(host, uiApi);
      }
      try {
        __require("uxp").entrypoints.setup({
          plugin: {
            create() {
              boot().catch(() => {
              });
            },
            destroy() {
              if (app.counter) app.counter.flush();
              stop();
              if (app.bridge) app.bridge.unwatchTracks();
              if (app.panel) app.panel.destroy();
              if (app.persistence) return app.persistence.saveNow();
            }
          },
          panels: {
            dynamicTime: {
              create(rootNode) {
                return mountPanel(rootNode);
              },
              show(rootNode) {
                return mountPanel(rootNode);
              }
            }
          }
        });
      } catch (e) {
      }
      if (typeof window !== "undefined") window.DynamicTime = { app, boot, mountPanel, uiApi };
      module.exports = { app, boot, mountPanel, uiApi, stop };
    }
  });
  require_main();
})();
