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

