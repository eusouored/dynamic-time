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

