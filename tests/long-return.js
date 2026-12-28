async () => {
  const { action, tick, project, visibility, advance, fireTimer, counter, assert } = sim;
  DynamicTime.uiApi.setResumeOnPlay(true);
  action("Iniciar");
  await tick(5000);
  const results = [];
  async function play(id, ms, expected) {
    for (let n = 1; n <= 12; n++) {
      mock.positions[id] = (mock.positions[id] || 0) + ms / 1000;
      advance(ms);
      const refresh = n % 3 === 0 ? fireTimer(3000) : null;
      await Promise.all([refresh, ms === 500 ? fireTimer(500) : null, n % 2 === 0 || ms !== 500 ? fireTimer() : null]);
      if (DynamicTime.uiApi.view().state === "contando") {
        counter("contando", expected);
        return n;
      }
    }
    return 0;
  }
  async function away() {
    visibility(true);
    advance(3600000);
    await fireTimer();
    visibility(false);
    await fireTimer(3000); await sim.frame();
  }
  await away();
  results.push(await play("A", 1000, 5000));
  await project("B");
  action("Iniciar");
  for (let i=0;i<90;i++) { sim.activity(); await tick(20000); }
  await away();
  await project("A");
  results.push(await play("A", 1000, 5000));
  await project("B");
  results.push(await play("B", 2000, 1800000));
  await away();
  results.push(await play("B", 500, 1800000));
  assert(results[3], 4, "two seconds at 500 ms");
  assert(results.every(n=>n>0), true, "samples until resume [same, A after B, slow B, fast samples], 0=stuck " + results);
  // Troca de projeto antes de a última consulta do play terminar.
  await away();
  for (let n = 0; n < 3; n++) {
    mock.positions.B += 0.5;
    advance(500);
    await fireTimer(500);
  }
  const bridge = DynamicTime.app.bridge;
  const read = bridge.sampleSequence.bind(bridge);
  let release;
  bridge.sampleSequence = p => new Promise(resolve => { release = () => resolve(read(p)); });
  mock.positions.B += 0.5;
  advance(500);
  const pending = fireTimer(500);
  await project("A");
  release();
  await pending;
  bridge.sampleSequence = read;
  counter("aguardando", 5000);
  await project("B");
  counter("aguardando", 1800000);
  return results;
}
