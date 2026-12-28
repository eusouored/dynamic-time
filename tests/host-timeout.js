async () => {
  const { action, advance, assert, counter, fireTimer, project, tick, visibility } = sim;
  const { bridge } = DynamicTime.app;
  const nativeTimeout = window.setTimeout;
  const nativeClear = window.clearTimeout;
  // Advance only the host deadline. Do not alter autosave or UI timers.
  const timers = new Map();
  let id = -1;
  window.setTimeout = (fn, ms, ...args) => {
    if (ms !== 2500) return nativeTimeout(fn, ms, ...args);
    timers.set(--id, fn);
    return id;
  };
  window.clearTimeout = timer => {
    if (!timers.delete(timer)) nativeClear(timer);
  };
  async function stall(method, period) {
    const original = bridge[method];
    let release;
    bridge[method] = () => new Promise(resolve => { release = resolve; });
    const pending = fireTimer(period);
    bridge[method] = original;
    assert(timers.size, 1, "one pending host deadline");
    advance(2500);
    timers.values().next().value();
    await pending;
    assert(timers.size, 0, "deadline cleared");
    return async value => { release(value); await Promise.resolve(); await Promise.resolve(); };
  }
  try {
    action("Iniciar");
    await tick(5000);
    visibility(true);
    advance(3600000);
    visibility(false);
    await fireTimer(3000);
    const latePosition = await stall("sampleSequence", 500);
    counter("foco", 5000);
    for (let i = 1; i <= 4; i++) {
      mock.positions.A = i / 2;
      advance(500);
      await fireTimer(500);
    }
    counter("contando", 5000);
    await latePosition({guid:"old", seconds:99, ticks:"99"});
    assert(bridge.playbackSample.guid, "A-seq", "late position ignored");
    const lateProject = await stall("activeProjectInfo", 3000);
    counter("foco", 5000);
    await project("B");
    await lateProject({path:"C:/sim/A.prproj", guid:"A", name:"Projeto A"});
    counter("aguardando", 0);
    assert(DynamicTime.uiApi.view().key, "path:c:/sim/b.prproj", "stale project ignored");
    action("Iniciar");
    const delayed = await stall("sampleSequence", 1000);
    await delayed({guid:"old", seconds:111, ticks:"111"});
    assert(bridge.lastPositions, null, "late movement ignored");
    action("Pausar");
    await tick(6000);
    counter("manual", 2500);
    assert(timers.size, 0, "no outstanding deadlines");
    return {expired:3, resumed:true, noStaleUpdates:true};
  } finally {
    window.setTimeout = nativeTimeout;
    window.clearTimeout = nativeClear;
  }
}
