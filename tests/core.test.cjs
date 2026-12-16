const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const bundlePath = path.join(__dirname, "..", "plugin", "main.js");
const selected = process.env.DYNAMIC_TIME_PLUGIN;
const selectedBundle = selected && fs.statSync(selected).isDirectory() ? path.join(selected, "main.js") : selected || bundlePath;

function loadPersistence() {
  const source = fs.readFileSync(selectedBundle, "utf8");
  const marker = "  require_main();";
  assert.ok(source.includes(marker), "bundle entrypoint marker exists");
  const instrumented = source.replace(
    marker,
    "  globalThis.__testPersistence = require_persistence();\n" + marker
  );
  const context = vm.createContext({
    console,
    Date,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Promise,
    JSON,
    Math,
    Object,
    Array,
    String,
    Number,
    Error
  });
  vm.runInContext(instrumented, context, { filename: selectedBundle });
  return context.__testPersistence;
}

function validData(revision) {
  return {
    version: 1,
    projects: {
      sentinel: {
        name: String(revision),
        path: "",
        guid: "",
        createdAt: 1,
        days: {},
        adjustments: [],
        undoable: null
      }
    }
  };
}

function serialize(revision, savedAt = 1) {
  return JSON.stringify({ ...validData(revision), savedAt });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

class MemoryAdapter {
  constructor(entries = {}) {
    this.files = new Map(Object.entries(entries));
    this.calls = [];
    this.fail = new Map();
    this.gates = new Map();
  }

  queueFailure(operation, result) {
    const queued = this.fail.get(operation) || [];
    queued.push(result);
    this.fail.set(operation, queued);
  }

  queueGate(operation, gate) {
    const queued = this.gates.get(operation) || [];
    queued.push(gate);
    this.gates.set(operation, queued);
  }

  async before(operation, ...args) {
    this.calls.push([operation, ...args]);
    const gates = this.gates.get(operation);
    if (gates?.length) await gates.shift().promise;
    const failures = this.fail.get(operation);
    if (failures?.length) {
      const failure = failures.shift();
      if (failure instanceof Error) throw failure;
      return failure;
    }
    return undefined;
  }

  async read(name) {
    const failed = await this.before("read", name);
    if (failed !== undefined) throw failed;
    return this.files.has(name) ? this.files.get(name) : null;
  }

  async write(name, contents) {
    const failed = await this.before("write", name);
    if (failed !== undefined) {
      if (failed instanceof Error) throw failed;
      return failed;
    }
    this.files.set(name, contents);
  }

  async exists(name) {
    const failed = await this.before("exists", name);
    if (failed !== undefined) throw failed;
    return this.files.has(name);
  }

  async rename(from, to) {
    const failed = await this.before("rename", from, to);
    if (failed !== undefined) {
      if (failed instanceof Error) throw failed;
      if (failed === false) return false;
    }
    if (!this.files.has(from)) return false;
    this.files.set(to, this.files.get(from));
    this.files.delete(from);
    return true;
  }
}

async function newPersistence(entries = {}) {
  const { Persistence } = loadPersistence();
  const adapter = new MemoryAdapter(entries);
  const persistence = new Persistence(adapter);
  persistence.bind(() => validData(persistence.revision || 0));
  return { adapter, persistence };
}

test("não sobrescreve o principal válido se falhar a rotação do backup", async () => {
  const { adapter, persistence } = await newPersistence({
    "dados.json": serialize("old", 1),
    "dados.bak.json": serialize("backup", 0)
  });
  await persistence.load();
  adapter.queueFailure("rename", false);

  await persistence.saveNow();

  assert.equal(JSON.parse(adapter.files.get("dados.json")).projects.sentinel.name, "old");
  assert.equal(JSON.parse(adapter.files.get("dados.bak.json")).projects.sentinel.name, "backup");
  assert.ok(persistence.lastError);
});

test("preserva principal corrompido se a quarentena retornar false", async () => {
  const corrupt = "{broken";
  const { adapter, persistence } = await newPersistence({ "dados.json": corrupt });
  const load = await persistence.load();
  assert.equal(load.source, null);
  adapter.queueFailure("rename", false);
  persistence.revision = "new";

  await persistence.saveNow();

  assert.equal(adapter.files.get("dados.json"), corrupt);
  assert.ok(persistence.lastError);
});

test("preserva principal corrompido se mover para quarentena lançar erro", async () => {
  const corrupt = "{broken";
  const { adapter, persistence } = await newPersistence({ "dados.json": corrupt });
  await persistence.load();
  adapter.queueFailure("rename", new Error("rename denied"));
  persistence.revision = "new";

  await persistence.saveNow();

  assert.equal(adapter.files.get("dados.json"), corrupt);
  assert.ok(persistence.lastError);
});

test("usa gravação direta quando promoção do temporário falha e principal está ausente", async () => {
  const { adapter, persistence } = await newPersistence();
  persistence.revision = "new";
  adapter.queueFailure("rename", false);

  await persistence.saveNow();

  assert.equal(JSON.parse(adapter.files.get("dados.json")).projects.sentinel.name, "new");
  assert.equal(persistence.lastError, null);
});

test("não sobrescreve principal se promoção falha depois de mover backup", async () => {
  const { adapter, persistence } = await newPersistence({
    "dados.json": serialize("old", 1)
  });
  await persistence.load();
  persistence.revision = "new";
  adapter.queueFailure("rename", undefined);
  adapter.queueFailure("rename", false);

  await persistence.saveNow();

  assert.equal(JSON.parse(adapter.files.get("dados.bak.json")).projects.sentinel.name, "old");
  assert.equal(JSON.parse(adapter.files.get("dados.json")).projects.sentinel.name, "new");
  assert.equal(persistence.lastError, null);
});

test("coalesce pedidos concorrentes e grava a revisão mais recente", async () => {
  const { adapter, persistence } = await newPersistence();
  persistence.revision = 1;
  const gate = deferred();
  adapter.queueGate("write", gate);

  const first = persistence.saveNow();
  await new Promise(resolve => setImmediate(resolve));
  persistence.revision = 2;
  const second = persistence.saveNow();
  gate.resolve();
  await Promise.all([first, second]);

  assert.equal(JSON.parse(adapter.files.get("dados.json")).projects.sentinel.name, "2");
  assert.equal(adapter.calls.filter(call => call[0] === "write" && call[1] === "dados.tmp.json").length, 2);
});

test("recupera o arquivo temporário mais novo após reload", async () => {
  const { adapter, persistence } = await newPersistence({
    "dados.json": serialize("older", 10),
    "dados.tmp.json": serialize("newer", 11)
  });

  const loaded = await persistence.load();

  assert.equal(loaded.source, "dados.tmp.json");
  assert.equal(loaded.data.projects.sentinel.name, "newer");
});

test("quando falta principal, conserva backup se promoção de TMP falha", async () => {
  const { adapter, persistence } = await newPersistence({
    "dados.bak.json": serialize("backup", 10)
  });
  await persistence.load();
  persistence.revision = "new";
  adapter.queueFailure("rename", false);

  await persistence.saveNow();

  assert.equal(JSON.parse(adapter.files.get("dados.bak.json")).projects.sentinel.name, "backup");
  assert.equal(JSON.parse(adapter.files.get("dados.json")).projects.sentinel.name, "new");
});


test("não cria principal se a gravação do temporário falhar", async () => {
  const { adapter, persistence } = await newPersistence();
  adapter.queueFailure("write", new Error("temporary write denied"));
  await persistence.saveNow();
  assert.equal(adapter.files.has("dados.json"), false);
  assert.ok(persistence.lastError);
});

test("não move nem sobrescreve principal que não pôde ler", async () => {
  const previous = serialize("old");
  const { adapter, persistence } = await newPersistence({ "dados.json": previous });
  await persistence.load();
  // read(TMP) succeeds, then reading the main file fails.
  adapter.queueFailure("read", undefined);
  adapter.queueFailure("read", new Error("main read denied"));
  await persistence.saveNow();
  assert.equal(adapter.files.get("dados.json"), previous);
  assert.equal(adapter.calls.some(([operation]) => operation === "rename"), false);
  assert.ok(persistence.lastError);
});
