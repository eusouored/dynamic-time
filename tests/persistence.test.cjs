"use strict";
// Regression tests for the persistence implementation embedded in plugin/main.js.
// No dependencies: `node tests/persistence.test.cjs [plugin-root]`.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const source = fs.readFileSync(path.join(root, "plugin", "main.js"), "utf8");
const start = source.indexOf("var Persistence = class {");
const endMarker = "      };\n      module.exports = { Persistence, uxpFolderAdapter, FILES: { MAIN, TMP, BAK } };";
const end = source.indexOf(endMarker, start);
assert(start >= 0 && end > start, "Persistence class anchor not found in main.js");
const body = source.slice(start, end + "      };".length);
const sandbox = {
  MAIN: "dados.json", TMP: "dados.tmp.json", BAK: "dados.bak.json",
  store: {
    emptyData: () => ({ version: 1, projects: {} }),
    normalize: (o) => ({ version: 1, projects: o.projects || {} })
  }
};
vm.createContext(sandbox);
vm.runInContext(body + "\nglobalThis.Persistence = Persistence;", sandbox);
const Persistence = sandbox.Persistence;

function data(label) { return { version: 1, projects: { [label]: { label } } }; }
function parsed(text) { return JSON.parse(text); }
function mockFs(initial = {}) {
  const files = new Map(Object.entries(initial));
  const faults = { write: new Map(), read: new Map(), rename: new Map() };
  const counts = { write: new Map(), read: new Map(), rename: new Map() };
  const hit = (op, key) => {
    const n = (counts[op].get(key) || 0) + 1;
    counts[op].set(key, n);
    const at = faults[op].get(key);
    if (at === n || at === Infinity) throw new Error(`injected ${op} failure ${key} #${n}`);
  };
  return {
    files, faults, counts,
    fail(op, key, nth = 1) { faults[op].set(key, nth); },
    failAlways(op, key) { faults[op].set(key, Infinity); },
    async read(name) { hit("read", name); return files.has(name) ? files.get(name) : null; },
    async write(name, text) { hit("write", name); files.set(name, text); },
    async rename(from, to) {
      hit("rename", `${from}->${to}`);
      if (!files.has(from)) return false;
      files.set(to, files.get(from)); files.delete(from); return true;
    },
    async exists(name) { return files.has(name); }
  };
}
function oldMain(label = "old") { return JSON.stringify({ savedAt: 1, ...data(label) }); }

async function main() {
  const results = [], failures = [];
  const cases = [
  ["TMP write failure preserves principal", async () => {
    const fsMock = mockFs({ "dados.json": oldMain() });
    fsMock.fail("write", "dados.tmp.json");
    const p = new Persistence(fsMock); p.bind(() => data("new")); await p.saveNow();
    assert.deepEqual(parsed(fsMock.files.get("dados.json")).projects, { old: { label: "old" } },
      "failed TMP write must leave principal untouched");
  }],
  ["TMP readback failure preserves principal", async () => {
    const fsMock = mockFs({ "dados.json": oldMain() });
    fsMock.fail("read", "dados.tmp.json", 1); // write succeeds; verification read fails
    const p = new Persistence(fsMock); p.bind(() => data("new")); await p.saveNow();
    assert.deepEqual(parsed(fsMock.files.get("dados.json")).projects, { old: { label: "old" } },
      "failed TMP readback must leave principal untouched");
  }],
  ["promotion rename failure leaves recoverable state", async () => {
    const fsMock = mockFs({ "dados.json": oldMain() });
    fsMock.fail("rename", "dados.tmp.json->dados.json");
    const p = new Persistence(fsMock); p.bind(() => data("new")); await p.saveNow();
    const recoverable = ["dados.json", "dados.bak.json", "dados.tmp.json"]
      .some((name) => { try { return fsMock.files.has(name) && JSON.parse(fsMock.files.get(name)).projects; } catch { return false; } });
    assert(recoverable, "temporary promotion failure must leave at least one valid recoverable copy");
    assert.deepEqual(parsed(fsMock.files.get("dados.bak.json")).projects, { old: { label: "old" } },
      "old main should be retained in backup during failed promotion");
  }],
  ["verified recovered TMP is promoted before a new failing write", async () => {
    const temporary = JSON.stringify({ savedAt: 3, ...data("recovered") });
    const fsMock = mockFs({ "dados.json": oldMain(), "dados.tmp.json": temporary });
    const p = new Persistence(fsMock);
    assert.equal((await p.load()).source, "dados.tmp.json");
    p.bind(() => data("pending"));
    fsMock.fail("write", "dados.tmp.json");
    await p.saveNow();
    assert.equal(fsMock.files.get("dados.json"), temporary);
    assert.equal(fsMock.files.get("dados.bak.json"), oldMain());
    assert(p.lastError);
  }],
  ["valid backup selected when main is corrupt", async () => {
    const backup = JSON.stringify({ savedAt: 2, ...data("backup") });
    const fsMock = mockFs({ "dados.json": "{corrupt", "dados.bak.json": backup });
    const p = new Persistence(fsMock); const loaded = await p.load();
    assert.equal(loaded.source, "dados.bak.json");
    assert.deepEqual(JSON.parse(JSON.stringify(loaded.data.projects)), { backup: { label: "backup" } });
  }],
  ["invalid numeric total selects backup instead of normalizing to zero", async () => {
    const broken = JSON.stringify({ savedAt: 9, projects: { main: { days: { "2026-12-20": { worked: "oops", adjust: 0 } } } } });
    const backup = JSON.stringify({ savedAt: 2, ...data("backup") });
    const fsMock = mockFs({ "dados.json": broken, "dados.bak.json": backup });
    const p = new Persistence(fsMock); const loaded = await p.load();
    assert.equal(loaded.source, "dados.bak.json");
    assert.deepEqual(JSON.parse(JSON.stringify(loaded.data.projects)), { backup: { label: "backup" } });
  }],
  ["transient main read retries and keeps the newer principal", async () => {
    const newer = JSON.stringify({ savedAt: 9, ...data("newer") });
    const olderBackup = JSON.stringify({ savedAt: 2, ...data("older") });
    const fsMock = mockFs({ "dados.json": newer, "dados.bak.json": olderBackup });
    fsMock.fail("read", "dados.json", 1);
    const p = new Persistence(fsMock); const loaded = await p.load();
    assert.equal(loaded.source, "dados.json");
    assert.deepEqual(JSON.parse(JSON.stringify(loaded.data.projects)), { newer: { label: "newer" } });
    p.bind(() => data("saved")); await p.saveNow();
    assert.deepEqual(parsed(fsMock.files.get("dados.bak.json")).projects, { newer: { label: "newer" } });
    await p.saveNow();
    assert.deepEqual(parsed(fsMock.files.get("dados.json")).projects, { saved: { label: "saved" } });
    assert.deepEqual(parsed(fsMock.files.get("dados.bak.json")).projects, { saved: { label: "saved" } },
      "second rotation must use current recovered state, not the stale pre-retry backup");
  }],
  ["persistent main read failure blocks writes and preserves bytes", async () => {
    const mainBytes = oldMain("newer");
    const backup = JSON.stringify({ savedAt: 1, ...data("older") });
    const fsMock = mockFs({ "dados.json": mainBytes, "dados.bak.json": backup });
    fsMock.failAlways("read", "dados.json");
    const p = new Persistence(fsMock); await p.load(); p.bind(() => data("replacement"));
    await p.saveNow(); await p.saveNow();
    assert(p.lastError);
    assert.equal(fsMock.files.get("dados.json"), mainBytes);
    assert.equal(fsMock.files.get("dados.bak.json"), backup);
  }],
  ["persistent TMP read failure blocks writes and preserves all files", async () => {
    const mainBytes = oldMain("newer"), tmpBytes = oldMain("possible-newer");
    const fsMock = mockFs({ "dados.json": mainBytes, "dados.tmp.json": tmpBytes });
    fsMock.failAlways("read", "dados.tmp.json");
    const p = new Persistence(fsMock); await p.load(); p.bind(() => data("replacement"));
    await p.saveNow();
    assert(p.lastError);
    assert.equal(fsMock.files.get("dados.json"), mainBytes);
    assert.equal(fsMock.files.get("dados.tmp.json"), tmpBytes);
  }],
  ["concurrent saveNow awaits queued latest write", async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const fsMock = mockFs({});
    const baseWrite = fsMock.write;
    let first = true;
    fsMock.write = async (name, text) => {
      if (name === "dados.tmp.json" && first) { first = false; await gate; }
      return baseWrite(name, text);
    };
    let current = "first";
    const p = new Persistence(fsMock); p.bind(() => data(current));
    const firstSave = p.saveNow();
    await Promise.resolve();
    current = "second";
    const queuedSave = p.saveNow();
    release();
    await Promise.all([firstSave, queuedSave]);
    assert.deepEqual(parsed(fsMock.files.get("dados.json")).projects, { second: { label: "second" } },
      "all saveNow callers must resolve after the queued latest state is persisted");
  }]
  ];
  for (const [name, run] of cases) {
    try { await run(); results.push(name); }
    catch (error) { failures.push({ name, error: error.message }); }
  }
  process.stdout.write(JSON.stringify({ root, passed: results.length, failed: failures.length, results, failures }, null, 2) + "\n");
  if (failures.length) process.exitCode = 1;
}
main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
