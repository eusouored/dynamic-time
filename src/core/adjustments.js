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

