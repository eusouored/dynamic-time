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

