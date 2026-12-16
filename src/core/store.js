  // src/core/store.js
  var require_store = __commonJS({
    "src/core/store.js"(exports, module) {
      "use strict";
      var PAUSE_KINDS = ["inatividade", "manual", "foco"];
      function emptyData() {
        return { version: 1, projects: {} };
      }
      function emptyDay() {
        return { worked: 0, adjust: 0, pauses: { inatividade: 0, manual: 0, foco: 0 } };
      }
      function normalize(raw) {
        const data = emptyData();
        if (!raw || typeof raw !== "object" || !raw.projects || typeof raw.projects !== "object") return data;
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

