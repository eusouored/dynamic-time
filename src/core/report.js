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

