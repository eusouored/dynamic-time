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
            // undefined distingue uma leitura interrompida de um projeto fechado.
            return undefined;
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
            if (/ACTIVAT/i.test(k)) add(v, () => {
              onSequenceChange();
              onActivity("sequencia:" + k);
            });
            else if (/CLOSE/i.test(k)) add(v, () => onSequenceChange());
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
        async playheadMoved(project) {
          const p = this.ppro;
          if (!p || !project) return false;
          const read = async () => {
            let seqPos = "", srcPos = "";
            try {
              const seq = typeof project.getActiveSequence === "function" ? await project.getActiveSequence() : null;
              if (seq && typeof seq.getPlayerPosition === "function") seqPos = str((await seq.getPlayerPosition()).ticks) + "@" + str(seq.guid);
            } catch (e) {
              this.diag.errors++;
            }
            try {
              if (p.SourceMonitor && typeof p.SourceMonitor.getPosition === "function") srcPos = str((await p.SourceMonitor.getPosition()).ticks);
            } catch (e) {
            }
            this.diag.playheadReads++;
            return seqPos + "|" + srcPos;
          };
          const gen = this.playheadGen;
          const now = await read();
          if (gen !== this.playheadGen) return false;
          const before = this.lastPositions;
          this.lastPositions = now;
          return before !== null && now !== before;
        }
        resetPlayhead() {
          this.playheadGen++;
          this.lastPositions = null;
        }
      };
      module.exports = { PremiereBridge };
    }
  });

