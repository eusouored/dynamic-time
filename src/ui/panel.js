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
        [S.FOCO]: { chip: "Fora do Premiere", chipCls: "chip-cinza", time: "", foot: () => "Retoma ao voltar", btn: "Pausar", icon: "pause", action: "pause" },
        [S.SEM_PROJETO]: { chip: "Sem projeto", chipCls: "chip-cinza", time: "muted", foot: () => "Abra um projeto", btn: "Iniciar", icon: "play", action: null }
      };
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
        e.setAttribute("tabindex", role === "menuitem" ? "-1" : "0");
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
          this.cardGeneration = 0;
          this._slotCard = null;
          this._slotKey = null;
          this._unwatch = null;
          this._build(root);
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
          if (this._unwatch) {
            this._unwatch();
            this._unwatch = null;
          }
        }
        _main() {
          const v = this.api.view();
          const look = LOOK[v.state];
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
          this.cardGeneration++;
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
          this.footTxt.textContent = warn || LOOK[v.state].foot(v);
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
          const look = LOOK[v.state];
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
          const closeStaleCard = this.card && (semProjeto || v.key !== this.cardKey);
          const restoreFocus = closeStaleCard && this.slot.contains(this.doc.activeElement);
          if (closeStaleCard) this.card = null;
          toggleClass(this.root, "detalhe", Boolean(this.card || this.toast));
          toggleClass(this.root, "cartao", Boolean(this.card));
          this._renderMenu(v);
          if (this.card === "ajustar" && this._slotCard === "ajustar" && this._slotKey === v.key) this._refreshAdjust();
          else this._renderSlot(v);
          this.update();
          if (restoreFocus) this.moreBtn.focus();
        }
        _buildMenu() {
          const d = this.doc, menu = el(d, "div", "dt-menu hidden");
          menu.setAttribute("id", "dt-action-menu");
          menu.setAttribute("role", "menu");
          menu.setAttribute("aria-label", "Mais a\xE7\xF5es");
          this.menuItems = [];
          const item = (label, fn) => {
            const i = asButton(el(d, "div", "dt-menu-item", label), null, () => {
              if (i.getAttribute("aria-disabled") !== "true") fn();
            }, "menuitem");
            const index = this.menuItems.push(i) - 1;
            i.addEventListener("focus", () => { this.menuIndex = index; });
            menu.appendChild(i);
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
          return menu;
        }
        _renderMenu(v) {
          toggleClass(this.menu, "hidden", !this.menuOpen);
          if (!this.menuOpen) return;
          const has = v.state !== S.SEM_PROJETO;
          this.menuItems.forEach((item, index) => {
            const enabled = has && (index !== 1 || v.canUndo);
            item.setAttribute("aria-disabled", String(!enabled));
            toggleClass(item, "off", !enabled);
          });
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
          const saveButton = this.exportSaveButton = asButton(el(d, "div", "dt-btn cinza", "Salvar CSV\u2026"), null, async () => {
            if (this._exporting) return;
            const generation = this.cardGeneration;
            this._exporting = true;
            saveButton.setAttribute("aria-disabled", "true");
            let result;
            try {
              result = await this.api.exportCsv();
            } catch (e) {
              result = { error: true };
            } finally {
              this._exporting = false;
              this.exportSaveButton.setAttribute("aria-disabled", "false");
            }
            if (!result || !result.ok && !result.error) return;
            const message = result.ok ? "Relat\xF3rio salvo" : "N\xE3o foi poss\xEDvel salvar o arquivo";
            this.toast = { text: message, until: Date.now() + 6e3 };
            if (this.card === "exportar" && this.cardGeneration === generation) this._closeCard();
            else if (!this.card) this.render();
          });
          saveButton.setAttribute("aria-disabled", String(Boolean(this._exporting)));
          add(actions, saveButton);
          add(c, actions);
          return c;
        }
      };
      module.exports = { Panel, LOOK };
    }
  });

