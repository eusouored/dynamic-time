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
        setProject(resolved, wallNow) {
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
          this._set(S.AGUARDANDO, "projeto");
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
        /** Só é chamado se existir uma forma confiável de saber o foco do Premiere. */
        focus(hasFocus) {
          this.flush();
          if (!hasFocus && (this.state === S.CONTANDO || this.state === S.INATIVO)) this._set(S.FOCO, "foco");
        }
        /** Computador vai dormir: credita até agora e não soma o período ausente. */
        sleep() {
          this.flush();
          if (this.state === S.CONTANDO) this._set(S.INATIVO, "suspensao");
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

