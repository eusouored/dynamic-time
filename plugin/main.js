"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // src/core/time.js
  var require_time = __commonJS({
    "src/core/time.js"(exports, module) {
      "use strict";
      var MS_SECOND = 1e3;
      var MS_MINUTE = 60 * MS_SECOND;
      var MS_HOUR = 60 * MS_MINUTE;
      function createClock(env) {
        const g = env || (typeof globalThis !== "undefined" ? globalThis : {});
        const hasPerf = g.performance && typeof g.performance.now === "function";
        return {
          monotonic: hasPerf,
          mono: hasPerf ? () => g.performance.now() : () => Date.now(),
          wall: () => Date.now()
        };
      }
      function formatHMS(ms, opts) {
        const signed = opts && opts.signed;
        const neg = ms < 0;
        let s = Math.floor(Math.abs(ms) / MS_SECOND);
        const h = Math.floor(s / 3600);
        s -= h * 3600;
        const m = Math.floor(s / 60);
        s -= m * 60;
        const txt = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        if (neg) return "-" + txt;
        return signed && ms > 0 ? "+" + txt : txt;
      }
      function dateKey(wallMs) {
        const d = new Date(wallMs);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }
      function formatDateBR(key) {
        const [y, m, d] = key.split("-");
        return `${d}/${m}/${y}`;
      }
      function nextLocalMidnight(wallMs) {
        const d = new Date(wallMs);
        d.setHours(24, 0, 0, 0);
        return d.getTime();
      }
      function splitByDay(wallEnd, amount) {
        const out = [];
        if (amount <= 0) return out;
        let start = wallEnd - amount;
        let remaining = amount;
        while (remaining > 0) {
          const boundary = nextLocalMidnight(start);
          const piece = Math.min(remaining, boundary - start);
          out.push({ key: dateKey(start), ms: piece });
          remaining -= piece;
          start += piece;
        }
        return out;
      }
      module.exports = { MS_SECOND, MS_MINUTE, MS_HOUR, createClock, formatHMS, dateKey, formatDateBR, splitByDay, nextLocalMidnight };
    }
  });

  // src/core/store.js
  var require_store = __commonJS({
    "src/core/store.js"(exports, module) {
      "use strict";
      var PAUSE_KINDS = ["inatividade", "manual", "foco"];
      function emptyData() {
        return { version: 1, projects: {}, resumeOnPlay: false };
      }
      function emptyDay() {
        return { worked: 0, adjust: 0, pauses: { inatividade: 0, manual: 0, foco: 0 } };
      }
      function normalize(raw) {
        const data = emptyData();
        if (!raw || typeof raw !== "object" || !raw.projects || typeof raw.projects !== "object") return data;
        data.resumeOnPlay = raw.resumeOnPlay === true;
        for (const [key, p] of Object.entries(raw.projects)) {
          if (!p || typeof p !== "object") continue;
          const proj = {
            key,
            name: String(p.name || ""),
            path: String(p.path || ""),
            guid: p.guid ? String(p.guid) : "",
            createdAt: Number(p.createdAt) || 0,
            days: {},
            adjustments: [],
            undoable: null
          };
          for (const [day, d] of Object.entries(p.days || {})) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !d) continue;
            const nd = emptyDay();
            nd.worked = Math.max(0, Math.round(Number(d.worked) || 0));
            nd.adjust = Math.round(Number(d.adjust) || 0);
            for (const k of PAUSE_KINDS) nd.pauses[k] = Math.max(0, Math.round(Number(d.pauses && d.pauses[k]) || 0));
            proj.days[day] = nd;
          }
          if (Array.isArray(p.adjustments)) {
            for (const a of p.adjustments) {
              if (a && typeof a.id === "string" && typeof a.day === "string" && Number.isFinite(Number(a.delta))) {
                proj.adjustments.push({ id: a.id, at: Number(a.at) || 0, day: a.day, delta: Math.round(Number(a.delta)) });
              }
            }
          }
          if (typeof p.undoable === "string" && proj.adjustments.some((a) => a.id === p.undoable)) proj.undoable = p.undoable;
          data.projects[key] = proj;
        }
        return data;
      }
      function ensureProject(data, info, wallNow) {
        let p = data.projects[info.key];
        if (!p) {
          p = { key: info.key, name: info.name || "", path: info.path || "", guid: info.guid || "", createdAt: wallNow, days: {}, adjustments: [], undoable: null };
          data.projects[info.key] = p;
        } else {
          if (info.name) p.name = info.name;
          if (info.guid) p.guid = info.guid;
        }
        return p;
      }
      function ensureDay(project, day) {
        if (!project.days[day]) project.days[day] = emptyDay();
        return project.days[day];
      }
      function addWorked(project, day, ms) {
        if (ms > 0) ensureDay(project, day).worked += Math.round(ms);
      }
      function addPause(project, day, kind, ms) {
        if (ms > 0 && PAUSE_KINDS.includes(kind)) ensureDay(project, day).pauses[kind] += Math.round(ms);
      }
      function projectTotal(project) {
        if (!project) return 0;
        let t = 0;
        for (const d of Object.values(project.days)) t += d.worked + d.adjust;
        return t;
      }
      module.exports = { PAUSE_KINDS, emptyData, emptyDay, normalize, ensureProject, ensureDay, addWorked, addPause, projectTotal };
    }
  });

  // src/core/counter.js
  var require_counter = __commonJS({
    "src/core/counter.js"(exports, module) {
      "use strict";
      var { splitByDay } = require_time();
      var store = require_store();
      var S = Object.freeze({
        SEM_PROJETO: "sem_projeto",
        AGUARDANDO: "aguardando",
        CONTANDO: "contando",
        INATIVO: "inativo",
        FOCO: "foco",
        MANUAL: "manual"
      });
      var PAUSE_OF = { [S.INATIVO]: "inatividade", [S.MANUAL]: "manual", [S.FOCO]: "foco" };
      var Counter = class {
        constructor(opts) {
          this.data = opts.data;
          this.clock = opts.clock;
          this.idleMs = opts.idleMs != null ? opts.idleMs : 3e4;
          this.maxGapMs = opts.maxGapMs != null ? opts.maxGapMs : 6e4;
          this.onChange = opts.onChange || (() => {
          });
          this.onCredit = opts.onCredit || (() => {
          });
          this.state = S.SEM_PROJETO;
          this.key = null;
          this.guid = "";
          this.lastMono = this.clock.mono();
          this.lastActivity = this.lastMono;
          this.sessionMs = 0;
        }
        get project() {
          return this.key ? this.data.projects[this.key] : null;
        }
        /** Credita o tempo decorrido desde a última medição. Seguro chamar a qualquer momento. */
        flush() {
          const mono = this.clock.mono();
          const wall = this.clock.wall();
          const prev = this.lastMono;
          this.lastMono = mono;
          const dt = mono - prev;
          if (!(dt > 0) || !this.project) return 0;
          if (dt > this.maxGapMs) {
            this._suspend();
            return 0;
          }
          const p = this.project;
          let credited = 0;
          if (this.state === S.CONTANDO) {
            const deadline = this.lastActivity + this.idleMs;
            const end = Math.min(mono, deadline);
            const amount = Math.max(0, end - prev);
            if (amount > 0) {
              for (const piece of splitByDay(wall - (mono - end), amount)) store.addWorked(p, piece.key, piece.ms);
              this.sessionMs += amount;
              credited = amount;
            }
            if (mono >= deadline) {
              this.state = S.INATIVO;
              const idle = mono - Math.max(deadline, prev);
              if (idle > 0 && dt <= this.maxGapMs) for (const piece of splitByDay(wall, idle)) store.addPause(p, piece.key, "inatividade", piece.ms);
              this.onChange("inativo");
            }
          } else if (PAUSE_OF[this.state]) {
            if (dt <= this.maxGapMs) for (const piece of splitByDay(wall, dt)) store.addPause(p, piece.key, PAUSE_OF[this.state], piece.ms);
          }
          if (credited > 0) this.onCredit(credited);
          return credited;
        }
        tick() {
          return this.flush();
        }
        _set(state, reason) {
          if (this.state !== state) {
            this.state = state;
            this.onChange(reason || state);
          }
        }
        /** Troca de projeto ativo. resolved vem de identity.resolve(). */
        setProject(resolved, wallNow, manuallyPaused = false) {
          this.flush();
          if (!resolved || !resolved.key) {
            this.key = null;
            this.guid = "";
            this.sessionMs = 0;
            this._set(S.SEM_PROJETO, "sem-projeto");
            return;
          }
          const sameKey = resolved.key === this.key;
          store.ensureProject(this.data, resolved, wallNow != null ? wallNow : this.clock.wall());
          if (this.data.projects[resolved.key].path === "" && resolved.path) this.data.projects[resolved.key].path = resolved.path;
          this.key = resolved.key;
          this.guid = resolved.guid || "";
          if (sameKey) return;
          if (resolved.keepRunning && this.state !== S.SEM_PROJETO) {
            this.onChange("projeto");
            return;
          }
          this.sessionMs = 0;
          if (this.state === S.AGUARDANDO) this.onChange("projeto");
          this._set(manuallyPaused ? S.MANUAL : S.AGUARDANDO, "projeto");
        }
        start() {
          if (this.state !== S.AGUARDANDO) return false;
          this.flush();
          this.lastActivity = this.lastMono;
          this.sessionMs = 0;
          this._set(S.CONTANDO, "iniciar");
          return true;
        }
        /** Pausa manual. Funciona a partir de contando, inativo ou foco. */
        pause() {
          if (![S.CONTANDO, S.INATIVO, S.FOCO].includes(this.state)) return false;
          this.flush();
          this._set(S.MANUAL, "pausar");
          return true;
        }
        resume() {
          if (this.state !== S.MANUAL) return false;
          this.flush();
          this.lastActivity = this.lastMono;
          this._set(S.CONTANDO, "retomar");
          return true;
        }
        /** Qualquer atividade válida dentro do Premiere (edição, seleção, reprodução...). */
        activity() {
          if (![S.CONTANDO, S.INATIVO, S.FOCO].includes(this.state)) return false;
          this.flush();
          this.lastActivity = this.lastMono;
          if (this.state !== S.CONTANDO) this._set(S.CONTANDO, "atividade");
          return true;
        }
        suspend(creditElapsed = true) {
          if (creditElapsed) this.flush();
          else this.lastMono = this.clock.mono();
          this._suspend();
        }
        _suspend() {
          if (this.state === S.CONTANDO || this.state === S.INATIVO) this._set(S.FOCO, "suspensao");
        }
        view() {
          const p = this.project;
          return {
            state: this.state,
            name: p ? p.name : "",
            path: p ? p.path : "",
            total: p ? store.projectTotal(p) : 0,
            sessionMs: this.sessionMs,
            canUndo: !!(p && p.undoable)
          };
        }
      };
      module.exports = { Counter, S };
    }
  });

  // src/core/identity.js
  var require_identity = __commonJS({
    "src/core/identity.js"(exports, module) {
      "use strict";
      function normalizePath(p) {
        return String(p || "").trim().replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase();
      }
      function keyFor(path) {
        const n = normalizePath(path);
        return n ? "path:" + n : null;
      }
      function nameFromPath(path) {
        const base = String(path || "").split(/[\\/]/).pop() || "";
        return base.replace(/\.prproj$/i, "");
      }
      function isKnown(known, key) {
        if (!known) return false;
        if (typeof known.has === "function") return known.has(key);
        if (Array.isArray(known)) return known.includes(key);
        return Object.prototype.hasOwnProperty.call(known, key);
      }
      function resolve(info, prev, known) {
        if (!info) return { key: null, reason: "sem-projeto" };
        const key = keyFor(info.path);
        if (!key) return { key: null, reason: "nao-salvo" };
        const name = info.name ? String(info.name).replace(/\.prproj$/i, "") : nameFromPath(info.path);
        const guid = info.guid ? String(info.guid) : "";
        if (prev && prev.key === key) return { key, name, path: info.path, guid, keepRunning: true, reason: "mesmo" };
        const savedAs = !!(prev && prev.key && guid && prev.guid && prev.guid === guid) && !isKnown(known, key);
        return { key, name, path: info.path, guid, keepRunning: savedAs, reason: savedAs ? "salvar-como" : "outro" };
      }
      module.exports = { normalizePath, keyFor, nameFromPath, resolve };
    }
  });

  // src/core/adjustments.js
  var require_adjustments = __commonJS({
    "src/core/adjustments.js"(exports, module) {
      "use strict";
      var { ensureDay, projectTotal } = require_store();
      var { dateKey, MS_HOUR, MS_MINUTE } = require_time();
      function parseAmount(hoursText, minutesText) {
        const clean = (t) => String(t == null ? "" : t).trim();
        const h = clean(hoursText), m = clean(minutesText);
        if (h === "" && m === "") return { ok: false, error: "Informe horas ou minutos." };
        if (h !== "" && !/^\d{1,4}$/.test(h) || m !== "" && !/^\d{1,4}$/.test(m)) return { ok: false, error: "Use apenas n\xFAmeros inteiros." };
        const ms = Number(h || 0) * MS_HOUR + Number(m || 0) * MS_MINUTE;
        if (ms <= 0) return { ok: false, error: "Informe um valor maior que zero." };
        return { ok: true, ms };
      }
      function preview(project, mode, ms) {
        const current = projectTotal(project);
        const delta = mode === "descontar" ? -ms : ms;
        const newTotal = current + delta;
        if (newTotal < 0) return { ok: false, newTotal: null, max: current, error: "negativo" };
        return { ok: true, newTotal, delta };
      }
      var seq = 0;
      function makeId(wallNow) {
        seq = (seq + 1) % 1e6;
        return `adj-${wallNow.toString(36)}-${seq.toString(36)}`;
      }
      function apply(project, mode, ms, wallNow) {
        const p = preview(project, mode, ms);
        if (!p.ok) return { ok: false, error: p.error, max: p.max };
        const adj = { id: makeId(wallNow), at: wallNow, day: dateKey(wallNow), delta: p.delta };
        ensureDay(project, adj.day).adjust += adj.delta;
        project.adjustments.push(adj);
        project.undoable = adj.id;
        return { ok: true, adjustment: adj };
      }
      function undoLast(project) {
        if (!project || !project.undoable) return { ok: false };
        const idx = project.adjustments.findIndex((a) => a.id === project.undoable);
        if (idx < 0) {
          project.undoable = null;
          return { ok: false };
        }
        const adj = project.adjustments[idx];
        if (projectTotal(project) - adj.delta < 0) return { ok: false };
        ensureDay(project, adj.day).adjust -= adj.delta;
        project.adjustments.splice(idx, 1);
        project.undoable = null;
        return { ok: true, adjustment: adj };
      }
      module.exports = { parseAmount, preview, apply, undoLast };
    }
  });

  // src/core/report.js
  var require_report = __commonJS({
    "src/core/report.js"(exports, module) {
      "use strict";
      var { projectTotal } = require_store();
      function buildReport(project) {
        const keys = Object.keys(project && project.days || {}).sort();
        const rows = [];
        let worked = 0, adjust = 0, pauses = 0;
        let running = 0;
        for (const key of keys) {
          const d = project.days[key];
          const p = d.pauses.inatividade + d.pauses.manual + d.pauses.foco;
          if (d.worked === 0 && d.adjust === 0 && p === 0) continue;
          running += d.worked + d.adjust;
          rows.push({
            day: key,
            worked: d.worked,
            adjust: d.adjust,
            pauses: p,
            pauseInatividade: d.pauses.inatividade,
            pauseManual: d.pauses.manual,
            pauseFoco: d.pauses.foco,
            accumulated: running
          });
          worked += d.worked;
          adjust += d.adjust;
          pauses += p;
        }
        return {
          name: project ? project.name : "",
          path: project ? project.path : "",
          rows,
          totals: { worked, adjust, pauses, total: projectTotal(project) }
        };
      }
      module.exports = { buildReport };
    }
  });

  // src/core/csv.js
  var require_csv = __commonJS({
    "src/core/csv.js"(exports, module) {
      "use strict";
      var { formatHMS, formatDateBR } = require_time();
      var HEADER = ["Projeto", "Caminho", "Data", "Trabalhado", "Pausa por inatividade", "Pausa manual", "Pausa por perda de foco", "Ajustes", "Acumulado"];
      function cell(v) {
        const s = String(v == null ? "" : v);
        return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }
      function textCell(v) {
        const s = String(v == null ? "" : v);
        return cell(/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
      }
      function buildCsv(report) {
        const lines = [HEADER.map(cell).join(";")];
        for (const r of report.rows) {
          lines.push([
            textCell(report.name),
            textCell(report.path),
            ...[
              formatDateBR(r.day),
              formatHMS(r.worked),
              formatHMS(r.pauseInatividade),
              formatHMS(r.pauseManual),
              formatHMS(r.pauseFoco),
              formatHMS(r.adjust, { signed: true }),
              formatHMS(r.accumulated)
            ].map(cell)
          ].join(";"));
        }
        const t = report.totals;
        lines.push([
          textCell(report.name),
          textCell(report.path),
          ...[
            "TOTAL",
            formatHMS(t.worked),
            formatHMS(report.rows.reduce((a, r) => a + r.pauseInatividade, 0)),
            formatHMS(report.rows.reduce((a, r) => a + r.pauseManual, 0)),
            formatHMS(report.rows.reduce((a, r) => a + r.pauseFoco, 0)),
            formatHMS(t.adjust, { signed: true }),
            formatHMS(t.total)
          ].map(cell)
        ].join(";"));
        return "\uFEFF" + lines.join("\r\n") + "\r\n";
      }
      function suggestedFileName(name) {
        const base = String(name || "projeto").replace(/\.prproj$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "projeto";
        return `${base} - tempo.csv`;
      }
      module.exports = { HEADER, buildCsv, suggestedFileName };
    }
  });

  // src/platform/persistence.js
  var require_persistence = __commonJS({
    "src/platform/persistence.js"(exports, module) {
      "use strict";
      var store = require_store();
      var MAIN = "dados.json";
      var TMP = "dados.tmp.json";
      var BAK = "dados.bak.json";
      async function uxpFolderAdapter() {
        const { localFileSystem } = __require("uxp").storage;
        const folder = await localFileSystem.getDataFolder();
        async function get(name) {
          try {
            return await folder.getEntry(name);
          } catch (e) {
            if (typeof folder.getEntries !== "function") throw e;
            // Só trate como ausente se uma listagem bem-sucedida confirmar isso.
            if ((await folder.getEntries()).some((entry) => entry && entry.name === name)) throw e;
            return null;
          }
        }
        return {
          async read(name) {
            const f = await get(name);
            if (!f) return null;
            return await f.read();
          },
          async write(name, text) {
            const f = await folder.createFile(name, { overwrite: true });
            await f.write(text);
          },
          async rename(from, to) {
            const f = await get(from);
            if (!f) return false;
            await folder.renameEntry(f, to, { overwrite: true });
            return true;
          },
          async exists(name) {
            return !!await get(name);
          }
        };
      }
      var Persistence = class {
        constructor(adapter, opts) {
          this.fs = adapter;
          this.throttleMs = opts && opts.throttleMs || 15e3;
          this.timer = null;
          this.writing = null;
          this.pending = false;
          this.getData = null;
          this.lastError = null;
          this.loadFailed = false;
          this.mainIsOurs = false;
          this.hasVerifiedTemp = false;
          this.readBlocked = false;
        }
        _validDocument(obj) {
          const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
          const finite = (v) => (typeof v === "number" || typeof v === "string" && v.trim() !== "") &&
            Number.isFinite(Number(v));
          const optionalNumber = (o, k) => o[k] === void 0 || finite(o[k]);
          if (!plain(obj) || !plain(obj.projects) || !optionalNumber(obj, "savedAt") || !optionalNumber(obj, "version")) return false;
          for (const p of Object.values(obj.projects)) {
            if (!plain(p) || !optionalNumber(p, "createdAt")) return false;
            if (p.days !== void 0 && !plain(p.days)) return false;
            for (const [key, day] of Object.entries(p.days || {})) {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
              if (!plain(day) || !optionalNumber(day, "worked") || !optionalNumber(day, "adjust")) return false;
              if (day.worked !== void 0 && Number(day.worked) < 0) return false;
              if (day.pauses !== void 0 && !plain(day.pauses)) return false;
              for (const k of ["inatividade", "manual", "foco"]) {
                if (day.pauses && day.pauses[k] !== void 0 && (!finite(day.pauses[k]) || Number(day.pauses[k]) < 0)) return false;
              }
            }
            if (p.adjustments !== void 0 && !Array.isArray(p.adjustments)) return false;
            for (const a of p.adjustments || []) {
              if (!plain(a) || !optionalNumber(a, "at") || !optionalNumber(a, "delta")) return false;
            }
          }
          return true;
        }
        /** Examina com repetição para separar erro transitório de arquivo inválido. */
        async _inspect(name) {
          let lastError = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const text = await this.fs.read(name);
              if (text === null || text === void 0 || (name === TMP && String(text).trim() === "")) return { state: "absent", obj: null };
              try {
                const obj = JSON.parse(text);
                return this._validDocument(obj) ? { state: "valid", obj } : { state: "invalid", obj: null };
              } catch (e) { return { state: "invalid", obj: null }; }
            } catch (e) { lastError = e; }
          }
          try { if (!(await this.fs.exists(name))) return { state: "absent", obj: null }; }
          catch (e) { lastError = e; }
          return { state: "error", obj: null, error: lastError };
        }
        async load() {
          const m = await this._inspect(MAIN), b = await this._inspect(BAK), t = await this._inspect(TMP);
          if (m.state === "error" || t.state === "error" || (m.state !== "valid" && b.state === "error")) {
            this.readBlocked = true;
            this.loadFailed = true;
            this.lastError = new Error("Leitura persistente falhou; gravações bloqueadas para preservar os dados.");
          }
          const at = (x) => Number(x.obj.savedAt) || 0;
          let pick = null;
          if (m.state === "valid") {
            pick = t.state === "valid" && at(t) > at(m) ? [t, TMP] : [m, MAIN];
          } else if (b.state === "valid" && t.state === "valid") {
            pick = at(t) > at(b) ? [t, TMP] : [b, BAK];
          } else if (b.state === "valid") pick = [b, BAK];
          else if (t.state === "valid") pick = [t, TMP];
          if (pick) {
            this.hasVerifiedTemp = pick[1] === TMP;
            return { data: store.normalize(pick[0].obj), source: pick[1] };
          }
          if (m.state !== "absent" || b.state !== "absent" || t.state !== "absent") this.loadFailed = true;
          return { data: store.emptyData(), source: null };
        }
        bind(getData) {
          this.getData = getData;
        }
        /** Agenda um salvamento (no máximo um a cada throttleMs). */
        saveSoon() {
          if (this.timer) return;
          this.timer = setTimeout(() => {
            this.timer = null;
            this.saveNow();
          }, this.throttleMs);
        }
        /** Salva já (agrupando com uma gravação em andamento). */
        saveNow() {
          if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
          }
          if (this.writing) {
            this.pending = true;
            return this.writing;
          }
          this.writing = this._drain();
          return this.writing;
        }
        async _drain() {
          try {
            do {
              this.pending = false;
              await this._write();
            } while (this.pending);
          } finally {
            this.writing = null;
          }
        }
        /** Nome único de quarentena para o principal; nunca coincide com arquivo existente. */
        async _quarantineName() {
          const base = "dados.corrupt-" + Date.now();
          let name = base + ".json";
          for (let i = 1; await this.fs.exists(name); i++) name = base + "-" + i + ".json";
          return name;
        }
        async _promoteVerifiedTemp() {
          if (!(this.loadFailed && this.mainIsOurs)) {
            const m = await this._inspect(MAIN);
            if (m.state === "error") throw new Error("Não foi possível verificar o principal; gravação bloqueada.");
            if (m.state === "valid" && !this.loadFailed) {
              if (await this.fs.rename(MAIN, BAK) === false) throw new Error("Principal ausente antes do backup");
            } else if (m.state !== "absent") {
              if (await this.fs.rename(MAIN, await this._quarantineName()) === false) {
                throw new Error("Principal ausente antes da quarentena");
              }
            }
          }
          if (await this.fs.rename(TMP, MAIN) === false) throw new Error("TMP ausente na troca");
          this.mainIsOurs = true;
          this.hasVerifiedTemp = false;
        }
        async _write() {
          if (!this.getData) return;
          if (this.readBlocked) {
            this.lastError = this.lastError || new Error("Gravação bloqueada após erro persistente de leitura.");
            return;
          }
          try {
            if (this.hasVerifiedTemp) {
              if ((await this._inspect(TMP)).state !== "valid") throw new Error("TMP de recuperação ilegível");
              await this._promoteVerifiedTemp();
            }
            const text = JSON.stringify(Object.assign({ savedAt: Date.now() }, this.getData()));
            await this.fs.write(TMP, text);
            const check = await this.fs.read(TMP);
            if (check !== text) throw new Error("Verificação do arquivo temporário falhou");
            this.hasVerifiedTemp = true;
            await this._promoteVerifiedTemp();
            this.lastError = null;
          } catch (e) {
            this.lastError = e;
          }
        }
      };
      module.exports = { Persistence, uxpFolderAdapter, FILES: { MAIN, TMP, BAK } };
    }
  });

  // src/platform/premiere.js
  var require_premiere = __commonJS({
    "src/platform/premiere.js"(exports, module) {
      "use strict";
      function loadPpro() {
        try {
          return __require("premierepro");
        } catch (e) {
          return null;
        }
      }
      function str(v) {
        if (v == null) return "";
        try {
          return typeof v === "string" ? v : typeof v.toString === "function" ? v.toString() : String(v);
        } catch (e) {
          return "";
        }
      }
      var PremiereBridge = class {
        constructor(ppro) {
          this.ppro = ppro || loadPpro();
          this.trackListeners = [];
          this.lastPositions = null;
          this.playbackSample = null;
          this.playbackMatches = 0;
          this.trackGen = 0;
          this.playheadGen = 0;
          this.available = !!this.ppro;
          this.diag = { globalEvents: 0, trackEvents: 0, playheadReads: 0, errors: 0 };
        }
        async activeProjectInfo() {
          if (!this.ppro) return null;
          try {
            const project = await this.ppro.Project.getActiveProject();
            if (!project) return null;
            return { path: str(project.path), name: str(project.name), guid: str(project.guid), _project: project };
          } catch (e) {
            this.diag.errors++;
            throw e;
          }
        }
        /**
         * Assina os eventos globais.
         * onActivity: algo foi feito no projeto; onProjectChange: projeto aberto/fechado/ativado; onSequenceChange.
         */
        subscribeGlobal({ onActivity, onProjectChange, onSequenceChange }) {
          const p = this.ppro;
          if (!p || !p.EventManager || !p.Constants) return 0;
          const add = (name, fn) => {
            try {
              p.EventManager.addGlobalEventListener(name, fn);
              this.diag.globalEvents++;
            } catch (e) {
              this.diag.errors++;
            }
          };
          const groups = p.Constants;
          const each = (group, fn) => {
            const g = groups[group];
            if (!g) return;
            for (const [k, v] of Object.entries(g)) if (typeof v === "string") fn(k, v);
          };
          each("ProjectEvent", (k, v) => {
            if (/OPEN|ACTIVAT|CLOSE/i.test(k)) add(v, () => onProjectChange(k));
            else add(v, () => onActivity("projeto:" + k));
          });
          each("SequenceEvent", (k, v) => {
            if (/ACTIVAT|CLOSE/i.test(k)) add(v, () => onSequenceChange());
            else add(v, () => onActivity("sequencia:" + k));
          });
          each("OperationCompleteEvent", (k, v) => add(v, () => onActivity("operacao:" + k)));
          return this.diag.globalEvents;
        }
        /** Assina eventos das trilhas da sequência ativa (edições na timeline). Refaz a cada troca de sequência. */
        async watchTracks(project, onActivity) {
          const p = this.ppro;
          this.unwatchTracks();
          const gen = this.trackGen;
          const mine = [];
          const stale = () => {
            if (gen === this.trackGen) return false;
            for (const l of mine) this._removeListener(l);
            this.trackListeners = this.trackListeners.filter((l) => !mine.includes(l));
            return true;
          };
          if (!p || !project || typeof project.getActiveSequence !== "function") return;
          try {
            const seq = await project.getActiveSequence();
            if (stale() || !seq) return;
            const kinds = [
              ["VideoTrackEvent", "getVideoTrackCount", "getVideoTrack"],
              ["AudioTrackEvent", "getAudioTrackCount", "getAudioTrack"]
            ];
            for (const [group, countFn, getFn] of kinds) {
              const events = p.Constants && p.Constants[group];
              if (!events || typeof seq[countFn] !== "function") continue;
              const n = await seq[countFn]();
              if (stale()) return;
              for (let i = 0; i < n && i < 64; i++) {
                const track = await seq[getFn](i);
                if (stale()) return;
                for (const v of Object.values(events)) {
                  if (typeof v !== "string") continue;
                  const fn = () => onActivity("trilha");
                  try {
                    p.EventManager.addEventListener(track, v, fn);
                    const l = [track, v, fn];
                    this.trackListeners.push(l);
                    mine.push(l);
                    this.diag.trackEvents++;
                  } catch (e) {
                    this.diag.errors++;
                  }
                }
              }
            }
          } catch (e) {
            this.diag.errors++;
          }
        }
        _removeListener([t, v, fn]) {
          const p = this.ppro;
          try {
            if (p && p.EventManager.removeEventListener) p.EventManager.removeEventListener(t, v, fn);
          } catch (e) {
          }
        }
        unwatchTracks() {
          this.trackGen++;
          for (const l of this.trackListeners) this._removeListener(l);
          this.trackListeners = [];
        }
        /**
         * Lê a posição da agulha da sequência ativa e do Source Monitor.
         * Retorna true se alguma mudou desde a leitura anterior (reprodução ou movimento da agulha).
         */
        async sampleSequence(project) {
          try {
            if (!project || typeof project.getActiveSequence !== "function") return null;
            const seq = await project.getActiveSequence();
            if (!seq || typeof seq.getPlayerPosition !== "function") return null;
            const position = await seq.getPlayerPosition();
            const guid = str(seq.guid);
            return position && guid ? { guid, ticks: str(position.ticks), seconds: position.seconds } : null;
          } catch (e) {
            this.diag.errors++;
            return null;
          }
        }
        async playheadMoved(project) {
          const p = this.ppro;
          if (!p || !project) return false;
          const gen = this.playheadGen;
          const sample = await this.sampleSequence(project);
          let srcPos = "";
          try {
            if (p.SourceMonitor && typeof p.SourceMonitor.getPosition === "function") srcPos = str((await p.SourceMonitor.getPosition()).ticks);
          } catch (e) {
          }
          this.diag.playheadReads++;
          if (gen !== this.playheadGen) return false;
          const before = this.lastPositions;
          this.lastPositions = { sample, srcPos };
          if (!before) return false;
          const sequenceMoved = sample && before.sample && sample.guid === before.sample.guid &&
            sample.ticks !== "" && before.sample.ticks !== "" && sample.ticks !== before.sample.ticks;
          const sourceMoved = srcPos !== "" && before.srcPos !== "" && srcPos !== before.srcPos;
          return Boolean(sequenceMoved || sourceMoved);
        }
        async playbackProgressed(project, mono) {
          const gen = this.playheadGen;
          const sample = await this.sampleSequence(project);
          this.diag.playheadReads++;
          if (gen !== this.playheadGen) return false;
          const at = mono();
          const before = this.playbackSample;
          this.playbackSample = sample && Number.isFinite(sample.seconds) ? { ...sample, at } : null;
          const elapsed = before ? (at - before.at) / 1000 : 0;
          const rate = this.playbackSample && before ? (sample.seconds - before.seconds) / elapsed : 0;
          // Exige três avanços consecutivos próximos de 1x na mesma sequência.
          const matches = this.playbackSample && before && sample.guid === before.guid &&
            elapsed >= 0.32 && elapsed <= 3.2 && rate >= 0.8 && rate <= 1.2;
          this.playbackMatches = matches ? this.playbackMatches + 1 : 0;
          return this.playbackMatches >= 3;
        }
        resetPlayhead() {
          this.playheadGen++;
          this.lastPositions = null;
          this.playbackSample = null;
          this.playbackMatches = 0;
        }
      };
      module.exports = { PremiereBridge };
    }
  });

  // src/ui/panel.js
  var require_panel = __commonJS({
    "src/ui/panel.js"(exports, module) {
      "use strict";
      var { formatHMS, formatDateBR } = require_time();
      var { S } = require_counter();
      var ICON = {
        play: '<svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1.5 1.3v9.4c0 .6.7 1 1.2.6l6.6-4.7c.4-.3.4-.9 0-1.2L2.7.7c-.5-.4-1.2 0-1.2.6z" fill="currentColor"/></svg>',
        pause: '<svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><rect x="1" y="1" width="3" height="10" rx="1" fill="currentColor"/><rect x="6" y="1" width="3" height="10" rx="1" fill="currentColor"/></svg>',
        more: '<svg width="14" height="4" viewBox="0 0 14 4" aria-hidden="true"><circle cx="2" cy="2" r="1.5" fill="currentColor"/><circle cx="7" cy="2" r="1.5" fill="currentColor"/><circle cx="12" cy="2" r="1.5" fill="currentColor"/></svg>',
        close: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
      };
      var LOOK = {
        [S.AGUARDANDO]: { chip: "Aguardando", chipCls: "chip-cinza", time: "", foot: () => "Contagem n\xE3o iniciada", btn: "Iniciar", icon: "play", action: "start" },
        [S.CONTANDO]: { chip: "Contando", chipCls: "chip-verde", time: "verde", foot: (v) => "Sess\xE3o " + formatHMS(v.sessionMs), btn: "Pausar", icon: "pause", action: "pause" },
        [S.INATIVO]: { chip: "Inativo", chipCls: "chip-ambar", time: "", foot: () => "Retoma ao editar", btn: "Pausar", icon: "pause", action: "pause" },
        [S.MANUAL]: { chip: "Pausado", chipCls: "chip-ambar", time: "", foot: () => "Pausa manual", btn: "Retomar", icon: "play", action: "resume" },
        [S.FOCO]: { chip: "Pausado", chipCls: "chip-ambar", time: "", foot: () => "Retoma ao reproduzir ou editar", btn: "Pausar", icon: "pause", action: "pause" },
        [S.SEM_PROJETO]: { chip: "Sem projeto", chipCls: "chip-cinza", time: "muted", foot: () => "Abra um projeto", btn: "Iniciar", icon: "play", action: null }
      };
      var LOOK_PLAY = { chip: "Pausado", chipCls: "chip-ambar", time: "", foot: () => "Retoma ao dar play",
        btn: "Retomar", icon: "play", action: "start" };
      function el(doc, tag, cls, html) {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
      }
      function add(parent, ...children) {
        for (const c of children) if (c) parent.appendChild(c);
        return parent;
      }
      function toggleClass(e, cls, on) {
        const list = String(e.className || "").split(/\s+/).filter((c) => c && c !== cls);
        if (on) list.push(cls);
        e.className = list.join(" ");
      }
      function asButton(e, label, onClick, role = "button") {
        e.setAttribute("role", role);
        e.setAttribute("tabindex", role.indexOf("menuitem") === 0 ? "-1" : "0");
        if (label) e.setAttribute("aria-label", label);
        e.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onClick(ev);
        });
        e.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            onClick(ev);
          }
        });
        return e;
      }
      var Panel = class {
        /**
         * @param root   nó onde o painel é montado
         * @param api    { view(), start(), pause(), resume(), adjustPreview(mode,h,m), adjustApply(mode,h,m), undo(), report(), csvPreview(), exportCsv(), version }
         */
        constructor(root, api) {
          this.api = api;
          this.doc = root.ownerDocument || document;
          this.card = null;
          this.form = { mode: "adicionar", h: "", m: "", focus: "m" };
          this.toast = null;
          this.menuOpen = false;
          this.cardKey = null;
          this._slotCard = null;
          this._slotKey = null;
          this._unwatch = null;
          this._build(root);
          this.onPointer = () => toggleClass(this.root, "por-ponteiro", true);
          this.onKeyboard = (ev) => {
            if (ev.key && !["Shift", "Control", "Alt", "Meta"].includes(ev.key)) {
              toggleClass(this.root, "por-ponteiro", false);
            }
          };
          this.root.addEventListener("mousedown", this.onPointer);
          this.doc.addEventListener("keydown", this.onKeyboard, true);
          this.render();
        }
        _build(root) {
          const d = this.doc;
          const r = this.root = el(d, "div", "dt");
          this.saveStatus = el(d, "div", "dt-save-status");
          this.saveStatus.setAttribute("role", "status");
          this.saveStatus.setAttribute("aria-live", "polite");
          this.saveStatus.setAttribute("aria-atomic", "true");
          const head = el(d, "div", "dt-head");
          const logo = el(d, "img", "dt-logo");
          logo.src = "assets/logo.svg";
          logo.alt = "Dynamic Time";
          this.ver = el(d, "span", "dt-ver", "");
          add(head, logo, this.ver);
          const proj = el(d, "div", "dt-proj");
          const txt = el(d, "div", "dt-proj-txt");
          this.label = el(d, "span", "dt-label", "PROJETO");
          this.name = el(d, "span", "dt-name", "");
          add(txt, this.label, this.name);
          this.chip = el(d, "span", "dt-chip");
          this.chipLabel = el(d, "span", "dt-chip-label");
          add(this.chip, this.chipLabel);
          this.moreBtn = asButton(el(d, "div", "dt-icon-btn", ICON.more), "Mais a\xE7\xF5es", () => {
            if (this.menuOpen) this._closeMenu();
            else this._openMenu(0);
          });
          this.moreBtn.setAttribute("aria-haspopup", "menu");
          this.moreBtn.setAttribute("aria-controls", "dt-action-menu");
          this.moreBtn.addEventListener("keydown", (ev) => {
            if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
            ev.preventDefault();
            this._openMenu(ev.key === "ArrowUp" ? this.menuItems.length - 1 : 0);
          });
          add(proj, txt, this.chip, this.moreBtn);
          const bar = el(d, "div", "dt-bar");
          const hourglass = el(d, "img", "dt-hourglass");
          hourglass.src = "assets/hourglass.svg";
          hourglass.alt = "";
          const identity = el(d, "div", "dt-identity");
          const controls = el(d, "div", "dt-controls");
          add(identity, hourglass);
          add(bar, identity, controls);
          const time = el(d, "div", "dt-time");
          time.title = "Tempo acumulado";
          add(time, el(d, "span", "dt-time-label", "Tempo acumulado"));
          this.timeVal = el(d, "span", "dt-time-value", "00:00:00");
          this.saveMark = el(d, "span", "dt-save-mark",
            '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.2l5 9.1H1zM6 4.6v2.2m0 1.6v.1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/></svg>');
          this.saveMark.setAttribute("aria-hidden", "true");
          add(time, el(d, "div", "dt-time-line"));
          add(time.lastChild, this.saveMark, this.timeVal);
          this.slot = el(d, "div", "dt-slot");
          const spacer = el(d, "div", "dt-spacer");
          this.corpo = el(d, "div", "dt-corpo");
          add(this.corpo, time, this.slot, spacer);
          const foot = el(d, "div", "dt-foot");
          this.footTxt = el(d, "span", "dt-foot-txt", "");
          this.mainBtn = asButton(el(d, "div", "dt-main-btn", ""), null, () => this._main());
          add(foot, this.footTxt, this.mainBtn);
          this.menu = this._buildMenu();
          this.menu.addEventListener("click", (ev) => ev.stopPropagation());
          this.menu.addEventListener("keydown", (ev) => this._menuKey(ev));
          r.addEventListener("keydown", (ev) => {
            if (ev.key !== "Escape") return;
            if (this.menuOpen) this._closeMenu();
            else if (this.card) this._closeCard();
            else return;
            ev.preventDefault();
            ev.stopPropagation();
          });
          add(r, head, bar, proj, this.corpo, foot, this.menu, this.saveStatus);
          r.addEventListener("click", () => {
            if (this.menuOpen) this._closeMenu(false);
          });
          root.appendChild(r);
          let low = false;
          this._watchSize((width, height) => {
            const sized = width > 0 && height > 0;
            const nextLow = sized && (height < 220 || width < 200);
            const stacked = nextLow && width < 280 && height >= 130;
            const timeOnly = nextLow && (height < 42 || (width < 190 && !stacked));
            toggleClass(r, "compacto", width > 0 && width < 260);
            toggleClass(r, "pilha", stacked);
            toggleClass(r, "estreitissimo", stacked && width < 160);
            toggleClass(r, "so-tempo", timeOnly);
            toggleClass(r, "superbaixo", nextLow && height < 84);
            toggleClass(r, "menu-largo", nextLow && width >= 360);
            toggleClass(r, "com-nome", nextLow && width >= 440);
            toggleClass(r, "sem-estado", nextLow && !stacked && width < 360);
            toggleClass(r, "sem-marca", nextLow && !stacked && width < 260);
            if (timeOnly && this.menuOpen) this._closeMenu(false);
            if (nextLow === low) return;
            const focused = this.doc.activeElement;
            low = nextLow;
            toggleClass(r, "baixo", low);
            if (low) {
              add(identity, proj);
              bar.insertBefore(time, controls);
              add(controls, this.mainBtn, this.moreBtn);
              add(txt, this.footTxt);
            } else {
              r.insertBefore(proj, this.corpo);
              this.corpo.insertBefore(time, this.slot);
              add(foot, this.footTxt, this.mainBtn);
              add(proj, this.moreBtn);
            }
            if (!timeOnly && (focused === this.moreBtn || focused === this.mainBtn)) focused.focus();
          });
        }
        _watchSize(onSize) {
          const apply = () => {
            const rect = this.root.getBoundingClientRect();
            onSize(rect.width, rect.height);
            if (win && typeof win.getComputedStyle === "function") {
              const labelSize = parseFloat(win.getComputedStyle(this.chipLabel).fontSize);
              const largeText = labelSize >= 18;
              if (largeText !== this._largeText) {
                this._largeText = largeText;
                toggleClass(this.root, "texto-ampliado", largeText);
              }
            }
          };
          const win = this.doc.defaultView || (typeof window !== "undefined" ? window : null);
          if (win && typeof win.ResizeObserver === "function") {
            const ro = new win.ResizeObserver(apply);
            ro.observe(this.root);
            ro.observe(this.chipLabel);
            this._unwatch = () => {
              try {
                ro.disconnect();
              } catch (e) {
              }
            };
          } else if (win) {
            win.addEventListener("resize", apply);
            this._unwatch = () => {
              try {
                win.removeEventListener("resize", apply);
              } catch (e) {
              }
            };
          }
          apply();
        }
        /** Libera observador/listener de redimensionamento (chamado ao substituir o painel). */
        destroy() {
          this.root.removeEventListener("mousedown", this.onPointer);
          this.doc.removeEventListener("keydown", this.onKeyboard, true);
          if (this._unwatch) {
            this._unwatch();
            this._unwatch = null;
          }
        }
        _main() {
          const v = this.api.view();
          const look = v.awaitingPlay ? LOOK_PLAY : LOOK[v.state];
          if (!look.action) return;
          if (this.menuOpen) this._closeMenu(false);
          this.api[look.action]();
          this.render();
        }
        _openMenu(index) {
          this.menuOpen = true;
          this.render();
          this._focusMenuItem(index);
        }
        _closeMenu(returnFocus = true) {
          this.menuOpen = false;
          this.render();
          if (returnFocus) this.moreBtn.focus();
        }
        _focusMenuItem(index) {
          this.menuIndex = index;
          const item = this.menuItems[index];
          item.focus();
          const m = this.menu, bounds = m.getBoundingClientRect(), target = item.getBoundingClientRect();
          if (target.top < bounds.top) m.scrollTop -= bounds.top - target.top;
          else if (target.bottom > bounds.bottom) m.scrollTop += target.bottom - bounds.bottom;
        }
        _menuKey(ev) {
          const count = this.menuItems.length;
          let index;
          switch (ev.key) {
            case "ArrowDown": index = (this.menuIndex + 1) % count; break;
            case "ArrowUp": index = (this.menuIndex + count - 1) % count; break;
            case "ArrowLeft":
            case "ArrowRight":
              if (!this.root.classList.contains("menu-largo")) return;
              index = (this.menuIndex + (ev.key === "ArrowRight" ? 1 : count - 1)) % count;
              break;
            case "Home": index = 0; break;
            case "End": index = count - 1; break;
            case "Tab": this._closeMenu(); return;
            default: return;
          }
          ev.preventDefault();
          this._focusMenuItem(index);
        }
        _closeCard() {
          this.card = null;
          this.render();
          this.moreBtn.focus();
        }
        openCard(name) {
          this.menuOpen = false;
          this.card = name;
          this._slotCard = null;
          this.cardKey = this.api.view().key;
          if (name === "ajustar") this.form = { mode: "adicionar", h: "", m: "", focus: "h" };
          this.render();
          this._mostrarCard();
          if (name !== "ajustar") this.cardCloseBtn.focus();
        }
        /** Se o card não couber, rola o meio do painel até o início dele. */
        _mostrarCard() {
          const c = this.corpo, s = this.slot;
          if (!c || !s.getBoundingClientRect || c.scrollHeight <= c.clientHeight) return;
          c.scrollTop += s.getBoundingClientRect().top - c.getBoundingClientRect().top;
        }
        showToast(text, ms) {
          this.toast = { text, until: Date.now() + (ms || 8e3) };
          this.render();
        }
        /** Atualização leve, uma vez por segundo: só textos que mudam. */
        update() {
          const v = this.api.view();
          this.timeVal.textContent = v.state === S.SEM_PROJETO ? "00:00:00" : formatHMS(v.total);
          const warn = v.saveWarning || null;
          this.footTxt.textContent = warn || (v.awaitingPlay ? LOOK_PLAY : LOOK[v.state]).foot(v);
          if (this._saveWarning !== warn) {
            this._saveWarning = warn;
            this.footTxt.title = warn || "";
            this.saveMark.title = warn || "";
            this.timeVal.title = warn ? "Tempo acumulado · " + warn : "Tempo acumulado";
            this.saveStatus.textContent = warn || "";
            toggleClass(this.root, "aviso", Boolean(warn));
          }
          toggleClass(this.timeVal, "horas-longas", this.timeVal.textContent.length > 9);
          if (this.toast && Date.now() > this.toast.until) {
            this.toast = null;
            this.render();
          }
        }
        render() {
          const v = this.api.view();
          const look = v.awaitingPlay ? LOOK_PLAY : LOOK[v.state];
          this.ver.textContent = this.api.version ? "Vers\xE3o " + this.api.version : "";
          const semProjeto = v.state === S.SEM_PROJETO;
          this.name.textContent = semProjeto ? "Nenhum projeto aberto" : v.name;
          this.name.className = "dt-name" + (semProjeto ? " muted" : "");
          this.name.title = v.path || "";
          this.chipLabel.textContent = look.chip;
          this.chip.title = look.chip;
          this.chip.className = "dt-chip " + look.chipCls;
          this.timeVal.className = "dt-time-value" + (look.time ? " " + look.time : look.chipCls === "chip-ambar" ? " ambar" : "");
          this.mainBtn.innerHTML = ICON[look.icon] + "<span>" + look.btn + "</span>";
          this.mainBtn.setAttribute("aria-label", look.btn);
          this.mainBtn.title = look.btn;
          this.mainBtn.className = "dt-main-btn" + (look.action ? "" : " off");
          this.mainBtn.setAttribute("aria-disabled", look.action ? "false" : "true");
          toggleClass(this.moreBtn, "on", this.menuOpen);
          this.moreBtn.setAttribute("aria-expanded", String(this.menuOpen));
          toggleClass(this.root, "menu-aberto", this.menuOpen);
          if (semProjeto && this.card) this.card = null;
          if (this.card && v.key !== this.cardKey) this.card = null;
          toggleClass(this.root, "detalhe", Boolean(this.card || this.toast));
          toggleClass(this.root, "cartao", Boolean(this.card));
          this._renderMenu(v);
          if (this.card === "ajustar" && this._slotCard === "ajustar" && this._slotKey === v.key) this._refreshAdjust();
          else this._renderSlot(v);
          this.update();
        }
        _buildMenu() {
          const d = this.doc, menu = el(d, "div", "dt-menu hidden");
          menu.setAttribute("id", "dt-action-menu");
          menu.setAttribute("role", "menu");
          menu.setAttribute("aria-label", "Mais a\xE7\xF5es");
          this.menuItems = [];
          const item = (label, fn, role = "menuitem") => {
            const i = asButton(el(d, "div", "dt-menu-item", label), null, () => {
              if (i.getAttribute("aria-disabled") !== "true") fn();
            }, role);
            const index = this.menuItems.push(i) - 1;
            i.addEventListener("focus", () => { this.menuIndex = index; });
            menu.appendChild(i);
            return i;
          };
          item("Ajustar tempo", () => this.openCard("ajustar"));
          item("Desfazer \xFAltimo ajuste", () => {
            this.menuOpen = false;
            this._undo();
            this.moreBtn.focus();
          });
          const sep = el(d, "div", "dt-menu-sep");
          sep.setAttribute("role", "separator");
          menu.appendChild(sep);
          item("Ver relat\xF3rio", () => this.openCard("relatorio"));
          item("Exportar relat\xF3rio", () => this.openCard("exportar"));
          this.playSetting = item('<span class="dt-setting-label">Retomar ao dar play</span>', () => {
            this.api.setResumeOnPlay(!this.api.view().resumeOnPlay);
            this.render();
          }, "menuitemcheckbox");
          this.playSetting.setAttribute("aria-label", "Retomar ao dar play");
          this.playSetting.className += " dt-menu-setting";
          this.settingState = el(d, "span", "dt-setting-state");
          this.settingState.setAttribute("aria-hidden", "true");
          add(this.playSetting, this.settingState);
          return menu;
        }
        _renderMenu(v) {
          toggleClass(this.menu, "hidden", !this.menuOpen);
          if (!this.menuOpen) return;
          const has = v.state !== S.SEM_PROJETO;
          this.menuItems.forEach((item, index) => {
            const enabled = item === this.playSetting || (has && (index !== 1 || v.canUndo));
            item.setAttribute("aria-disabled", String(!enabled));
            toggleClass(item, "off", !enabled);
          });
          this.playSetting.setAttribute("aria-checked", String(v.resumeOnPlay));
          toggleClass(this.playSetting, "checked", v.resumeOnPlay);
          this.settingState.textContent = v.resumeOnPlay ? "Ligado" : "Desligado";
        }
        _undo() {
          const r = this.api.undo();
          if (r && r.ok) this.showToast("\xDAltimo ajuste desfeito");
          else this.render();
        }
        _renderSlot(v) {
          const d = this.doc;
          this.slot.innerHTML = "";
          this._slotCard = this.card;
          this._slotKey = v.key;
          if (this.card) {
            this.slot.appendChild(this["_card_" + this.card](v));
            return;
          }
          if (this.toast) {
            const t = el(d, "div", "dt-toast");
            t.setAttribute("role", "status");
            add(t, el(d, "span", "dt-toast-txt", this.toast.text));
            if (this.toast.undo && v.canUndo) add(t, asButton(el(d, "div", "dt-link", "Desfazer"), null, () => {
              this.toast = null;
              this._undo();
            }));
            this.slot.appendChild(t);
          }
        }
        _cardShell(title) {
          const d = this.doc;
          const c = el(d, "div", "dt-card");
          const h = el(d, "div", "dt-card-head");
          add(h, el(d, "span", "dt-card-title", title));
          this.cardCloseBtn = asButton(el(d, "div", "dt-icon-btn", ICON.close), "Fechar", () => this._closeCard());
          add(h, this.cardCloseBtn);
          add(c, h);
          return c;
        }
        _card_ajustar() {
          const d = this.doc, f = this.form;
          const c = this._cardShell("Ajustar tempo");
          this._focusTarget = null;
          const seg = el(d, "div", "dt-seg");
          seg.setAttribute("role", "radiogroup");
          for (const [mode, label] of [["adicionar", "Adicionar"], ["descontar", "Descontar"]]) {
            const it = asButton(el(d, "div", "dt-seg-item" + (f.mode === mode ? " on" : ""), label), null, () => {
              f.mode = mode;
              this._slotCard = null;
              this.render();
            });
            it.setAttribute("role", "radio");
            it.setAttribute("aria-checked", String(f.mode === mode));
            add(seg, it);
          }
          add(c, seg);
          const pv = this.api.adjustPreview(f.mode, f.h, f.m);
          const fields = el(d, "div", "dt-fields");
          const mk = (key, label, unit) => {
            const wrap = el(d, "label", "dt-field");
            add(wrap, el(d, "span", "dt-field-label", label));
            const erro = pv.error === "negativo" && key === "h";
            const box = el(d, "div", "dt-input-box" + (erro ? " erro" : ""));
            const inp = el(d, "input", "dt-input");
            inp.type = "text";
            inp.setAttribute("inputmode", "numeric");
            inp.value = f[key];
            inp.setAttribute("aria-label", label);
            inp.addEventListener("input", () => {
              f[key] = String(inp.value).replace(/\D/g, "").slice(0, 4);
              if (inp.value !== f[key]) inp.value = f[key];
              f.focus = key;
              this._refreshAdjust();
            });
            inp.addEventListener("focus", () => {
              f.focus = key;
              toggleClass(box, "focus", true);
            });
            inp.addEventListener("blur", () => toggleClass(box, "focus", false));
            add(box, inp, el(d, "span", "dt-unit", unit));
            add(wrap, box);
            if (key === f.focus) this._focusTarget = inp;
            return wrap;
          };
          add(fields, mk("h", "Horas", "h"), mk("m", "Minutos", "min"));
          add(c, fields);
          this._adjErr = el(d, "div", "dt-erro hidden", "");
          add(c, this._adjErr);
          const novo = el(d, "div", "dt-novo");
          add(novo, el(d, "span", null, "Novo total"));
          this._adjVal = el(d, "span", "dt-novo-val", "");
          add(novo, this._adjVal);
          add(c, novo);
          const actions = el(d, "div", "dt-actions");
          add(actions, asButton(el(d, "div", "dt-btn texto", "Cancelar"), null, () => this._closeCard()));
          this._adjApply = asButton(el(d, "div", "dt-btn cinza", "Aplicar"), null, () => this._applyAdjust());
          add(actions, this._adjApply);
          add(c, actions);
          this._refreshAdjust(pv);
          const target = this._focusTarget;
          if (target) setTimeout(() => {
            if (this.card === "ajustar" && this._focusTarget === target) target.focus();
          }, 0);
          return c;
        }
        _refreshAdjust(pvIn) {
          const f = this.form;
          const pv = pvIn || this.api.adjustPreview(f.mode, f.h, f.m);
          const showErr = pv.error === "negativo";
          toggleClass(this._adjErr, "hidden", !showErr);
          this._adjErr.textContent = showErr ? "O total n\xE3o pode ficar negativo. M\xE1ximo: " + formatHMS(pv.max) + "." : "";
          this._adjVal.textContent = pv.ok ? formatHMS(pv.newTotal) : "\u2014";
          this._adjVal.className = "dt-novo-val" + (pv.ok ? "" : " muted");
          this._adjApply.className = "dt-btn " + (pv.ok ? "cinza" : "off");
          this._adjApply.setAttribute("aria-disabled", pv.ok ? "false" : "true");
          const boxes = this.slot.querySelectorAll ? this.slot.querySelectorAll(".dt-input-box") : [];
          if (boxes.length === 2) toggleClass(boxes[0], "erro", showErr);
        }
        _applyAdjust() {
          const f = this.form;
          const r = this.api.adjustApply(f.mode, f.h, f.m);
          if (!r || !r.ok) {
            this._refreshAdjust();
            return;
          }
          this.card = null;
          const min = Math.round(Math.abs(r.delta) / 6e4);
          const qtd = min >= 60 ? formatHMS(Math.abs(r.delta)) : min + " min";
          this.toast = { text: qtd + (r.delta > 0 ? " adicionados" : " descontados"), until: Date.now() + 1e4, undo: true };
          this.render();
          this.moreBtn.focus();
        }
        _card_relatorio() {
          const d = this.doc;
          const c = this._cardShell("Relat\xF3rio do projeto");
          const rep = this.api.report();
          if (!rep.rows.length) {
            add(c, el(d, "div", "dt-vazio", "Ainda n\xE3o h\xE1 tempo registrado neste projeto."));
            return c;
          }
          const list = el(d, "div", "dt-rep-list");
          const row = (cls, a, b, x) => {
            const r = el(d, "div", "dt-rep-row" + (cls ? " " + cls : ""));
            add(r, el(d, "span", "dt-rep-c1", a), el(d, "span", "dt-rep-c2", b), el(d, "span", "dt-rep-c3", x));
            add(list, r);
          };
          row("head", "Data", "Trabalhado", "Pausas");
          for (const r of rep.rows) row("", formatDateBR(r.day), formatHMS(r.worked), formatHMS(r.pauses));
          if (rep.totals.adjust !== 0) row("", "Ajustes manuais", formatHMS(rep.totals.adjust, { signed: true }), "");
          row("total", "Total", formatHMS(rep.totals.total), formatHMS(rep.totals.pauses));
          add(c, list);
          return c;
        }
        _card_exportar() {
          const d = this.doc;
          const c = this._cardShell("Exportar relat\xF3rio");
          const prev = this.api.csvPreview();
          const pre = el(d, "div", "dt-pre", "");
          pre.textContent = prev;
          add(c, pre);
          add(c, el(d, "div", "dt-nota", "UTF-8 \xB7 separado por ponto e v\xEDrgula"));
          const actions = el(d, "div", "dt-actions");
          add(actions, asButton(el(d, "div", "dt-btn texto", "Cancelar"), null, () => this._closeCard()));
          add(actions, asButton(el(d, "div", "dt-btn cinza", "Salvar CSV\u2026"), null, async () => {
            const r = await this.api.exportCsv();
            if (r && r.ok) {
              this.card = null;
              this.toast = { text: "Relat\xF3rio salvo", until: Date.now() + 6e3 };
            } else if (r && r.error) {
              this.toast = { text: "N\xE3o foi poss\xEDvel salvar o arquivo", until: Date.now() + 8e3 };
              this.card = null;
            }
            this.render();
            if (!this.card) this.moreBtn.focus();
          }));
          add(c, actions);
          return c;
        }
      };
      module.exports = { Panel, LOOK };
    }
  });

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
      var startedProjects = new Map();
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
            onActivity: recordActivity,
            onProjectChange: () => refreshProject(),
            onSequenceChange: () => {
              app.bridge.resetPlayhead();
              return rewatchTracks();
            }
          });
          const every = (fn, ms) => {
            const t = setInterval(fn, ms);
            if (t && typeof t.unref === "function") t.unref();
            app.timers.push(t);
          };
          every(onTick, TICK_MS);
          // Entre ticks, consulte apenas projetos que aguardam reprodução.
          every(() => {
            const c = app.counter;
            if (canObservePlayback() && (awaitingPlayback(c) || c.state === S.FOCO)) {
              return observeReturn(c);
            }
          }, TICK_MS / 2);
          every(refreshProject, PROJECT_POLL_MS);
          if (!app.listenersAdded) {
            app.listenersAdded = true;
            try {
              window.addEventListener("sleep", () => {
                sleeping = true;
                suspendTracking();
              });
              window.addEventListener("awake", () => {
                sleeping = false;
                resumeObservation();
              });
              if (typeof document !== "undefined") {
                document.addEventListener("visibilitychange", () => {
                  if (canObservePlayback()) resumeObservation();
                  else suspendTracking();
                });
              }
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
      function awaitingPlayback(counter) {
        return counter.state === S.AGUARDANDO && counter.data.resumeOnPlay &&
          startedProjects.get(counter.key) === false;
      }
      var sleeping = false;
      function canObservePlayback() {
        return !sleeping && (typeof document === "undefined" ||
          (document.hidden !== true && document.visibilityState !== "hidden"));
      }
      function suspendTracking(creditElapsed = true) {
        app.bridge.resetPlayhead();
        app.counter.suspend(creditElapsed);
        app.persistence.saveNow();
      }
      function resumeObservation() {
        app.bridge.resetPlayhead();
        app.counter.flush();
        return refreshProject();
      }
      function recordActivity() {
        if (canObservePlayback() && projectConfirmed && !refreshing) {
          return app.counter.activity();
        }
        return false;
      }
      // Uma leitura UXP sem resposta não deve travar o próximo ciclo.
      // A operação nativa pode terminar depois. O resultado vencido é descartado.
      async function hostRead(request) {
        let timer;
        try {
          return await Promise.race([request, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("Tempo de consulta UXP excedido")), 2500);
          })]);
        } finally {
          clearTimeout(timer);
        }
      }
      var pollingGeneration = null;
      async function observeReturn(c) {
        if (pollingGeneration !== null && pollingGeneration === app.bridge.playheadGen) return;
        const bridge = app.bridge, generation = bridge.playheadGen, key = c.key;
        pollingGeneration = generation;
        try {
          // A consulta periódica pode coincidir com uma amostra de reprodução.
          if (refreshing) await refreshing;
          const current = () => key === c.key && generation === bridge.playheadGen &&
            canObservePlayback() && projectConfirmed && !refreshing &&
            (awaitingPlayback(c) || c.state === S.FOCO);
          if (!current() || !currentProject) return;
          // Os dois timers podem disparar juntos. Não duplique a mesma amostra.
          const previous = bridge.playbackSample;
          if (previous && app.clock.mono() - previous.at < 320) return;
          if (!await hostRead(bridge.playbackProgressed(currentProject, () => app.clock.mono()))) return;
          if (generation !== bridge.playheadGen) return;
          await refreshProject();
          if (!current()) return;
          if (awaitingPlayback(c)) uiApi.start();
          else c.activity();
        } catch (e) {
          if (generation === bridge.playheadGen) bridge.resetPlayhead();
          note("reprodução indisponível; nova leitura no próximo ciclo");
        } finally {
          if (pollingGeneration === generation) pollingGeneration = null;
        }
      }
      async function onTick() {
        try {
          const c = app.counter;
          if (!c) return;
          const crossedGap = app.clock.mono() - c.lastMono > c.maxGapMs;
          const visible = canObservePlayback();
          if (!visible && c.state === S.CONTANDO) c.suspend(false);
          c.tick();
          if (crossedGap) {
            app.bridge.resetPlayhead();
            if (visible) await refreshProject();
          }
          if (!canObservePlayback()) {
            c.suspend();
          } else if (awaitingPlayback(c) || c.state === S.FOCO) {
            await observeReturn(c);
          } else if (currentProject && projectConfirmed && !refreshing &&
                     (c.state === S.CONTANDO || c.state === S.INATIVO)) {
            const bridge = app.bridge, generation = bridge.playheadGen;
            if (pollingGeneration !== generation) {
              pollingGeneration = generation;
              let moved = false;
              try {
                moved = await hostRead(bridge.playheadMoved(currentProject));
              } catch (e) {
                if (generation === bridge.playheadGen) bridge.resetPlayhead();
                note("posição indisponível; nova leitura no próximo ciclo");
              } finally {
                if (pollingGeneration === generation) pollingGeneration = null;
              }
              if (moved && bridge.playheadGen === generation && c.state !== S.FOCO) recordActivity();
            }
          }
          if (app.panel) app.panel.update();
        } catch (e) {
          note("erro no tick: " + e);
        }
      }
      var currentProject = null;
      var projectConfirmed = false;
      var refreshing = null;
      var refreshAgain = false;
      function refreshProject() {
        if (refreshing) {
          refreshAgain = true;
        } else {
          refreshing = refreshPending();
        }
        return refreshing;
      }
      async function refreshPending() {
        try {
          do {
            refreshAgain = false;
            try {
              await refreshOnce();
            } catch (e) {
              projectConfirmed = false;
              suspendTracking(false);
              note("consulta do projeto indisponível; será repetida");
            }
          } while (refreshAgain);
        } finally {
          refreshing = null;
        }
      }
      async function refreshOnce() {
        const info = await hostRead(app.bridge.activeProjectInfo());
        const prev = app.counter.key ? { key: app.counter.key, guid: app.counter.guid } : null;
        const resolved = identity.resolve(info, prev, app.counter.data.projects);
        const changed = resolved.key !== app.counter.key;
        currentProject = info ? info._project : null;
        projectConfirmed = true;
        if (changed) {
          note("projeto: " + (resolved.key || "nenhum") + " (" + resolved.reason + ")");
          if (resolved.keepRunning && prev && startedProjects.has(prev.key)) {
            startedProjects.set(resolved.key, startedProjects.get(prev.key));
          }
          app.counter.setProject(resolved, app.clock.wall(), startedProjects.get(resolved.key) === true);
          app.bridge.resetPlayhead();
          void rewatchTracks();
          app.persistence.saveNow();
          render();
        } else if (resolved.key && resolved.name && app.counter.project && app.counter.project.name !== resolved.name) {
          app.counter.project.name = resolved.name;
          app.persistence.saveSoon();
          render();
        }
      }
      async function rewatchTracks() {
        if (currentProject) await app.bridge.watchTracks(currentProject, recordActivity);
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
          else if (ps && ps.readBlocked) saveWarning = "Sem salvar: falha de leitura";
          else if (ps && ps.lastError) saveWarning = "Falha ao salvar";
          else if (ps && ps.loadFailed) saveWarning = "Falha ao ler dados salvos";
          return Object.assign({}, v, { key: app.counter.key, saveWarning,
            resumeOnPlay: app.counter.data.resumeOnPlay, awaitingPlay: awaitingPlayback(app.counter) });
        },
        setResumeOnPlay(enabled) {
          app.counter.data.resumeOnPlay = enabled === true;
          app.bridge.resetPlayhead();
          app.persistence.saveNow();
        },
        start() {
          if (app.counter.start()) startedProjects.set(app.counter.key, false);
        },
        pause() {
          if (app.counter.pause()) startedProjects.set(app.counter.key, true);
        },
        resume() {
          if (app.counter.resume()) startedProjects.set(app.counter.key, false);
        },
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
              if (app.counter) {
                app.counter.flush();
                return app.persistence.saveNow();
              }
            }
          },
          panels: {
            dynamicTime: {
              create(rootNode) {
                return mountPanel(rootNode);
              },
              async show(rootNode) {
                await mountPanel(rootNode);
                if (canObservePlayback()) await resumeObservation();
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
