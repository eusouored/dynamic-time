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
            const entries = await folder.getEntries();
            if (entries.some((entry) => entry && entry.name === name)) throw e;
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
        }
        /** Examina um arquivo. state: "absent" | "valid" | "invalid" | "unreadable". */
        async _inspect(name) {
          let text;
          try {
            text = await this.fs.read(name);
          } catch (e) {
            return { state: "unreadable", obj: null };
          }
          if (text === null || text === void 0) return { state: "absent", obj: null };
          if (name === TMP && String(text).trim() === "") return { state: "absent", obj: null };
          try {
            const obj = JSON.parse(text);
            const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
            return isObj(obj) && isObj(obj.projects) ? { state: "valid", obj } : { state: "invalid", obj: null };
          } catch (e) {
            return { state: "invalid", obj: null };
          }
        }
        async load() {
          const m = await this._inspect(MAIN), b = await this._inspect(BAK), t = await this._inspect(TMP);
          const at = (x) => Number(x.obj.savedAt) || 0;
          let pick = null;
          if (m.state === "valid") {
            pick = t.state === "valid" && at(t) > at(m) ? [t, TMP] : [m, MAIN];
          } else if (b.state === "valid" && t.state === "valid") {
            pick = at(t) > at(b) ? [t, TMP] : [b, BAK];
          } else if (b.state === "valid") pick = [b, BAK];
          else if (t.state === "valid") pick = [t, TMP];
          if (pick) return { data: store.normalize(pick[0].obj), source: pick[1] };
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
          this.pending = true;
          if (this.writing) return this.writing;
          this.writing = this._drainWrites();
          return this.writing;
        }
        async _drainWrites() {
          try {
            while (this.pending) {
              this.pending = false;
              await this._write();
            }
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
        async _write() {
          if (!this.getData) return;
          let text;
          let promotionStarted = false;
          try {
            text = JSON.stringify(Object.assign({ savedAt: Date.now() }, this.getData()));
            await this.fs.write(TMP, text);
            const check = await this.fs.read(TMP);
            if (check !== text) throw new Error("verifica\xE7\xE3o do arquivo tempor\xE1rio falhou");
            const main = await this._inspect(MAIN);
            if (main.state === "unreadable") throw new Error("arquivo principal temporariamente ilegível");
            if (main.state !== "absent") {
              const canBackUp = main.state === "valid" && (!this.loadFailed || this.mainIsOurs);
              const target = canBackUp ? BAK : await this._quarantineName();
              if (await this.fs.rename(MAIN, target) === false) {
                throw new Error("não foi possível preservar o arquivo principal");
              }
            }
            promotionStarted = true;
            if (await this.fs.rename(TMP, MAIN) === false) throw new Error("TMP ausente na troca");
          } catch (e) {
            this.lastError = e;
            if (!promotionStarted) return;
            try {
              // O temporário já foi verificado e um principal existente foi preservado.
              if (await this.fs.exists(MAIN)) return;
              await this.fs.write(MAIN, text);
              if (await this.fs.read(MAIN) !== text) throw new Error("verificação da gravação direta falhou");
            } catch (e2) {
              this.lastError = e2;
              return;
            }
          }
          this.mainIsOurs = true;
          this.lastError = null;
        }
      };
      module.exports = { Persistence, uxpFolderAdapter, FILES: { MAIN, TMP, BAK } };
    }
  });

