async () => {
  const { action, counter, tick, assert } = sim;
  action("Iniciar");
  await tick(10000);
  counter("contando", 10000);
  const key = DynamicTime.uiApi.view().key;
  mock.failActive = true;
  sim.advance(3000);
  await sim.fireTimer(3000);
  assert(DynamicTime.uiApi.view().key, key, "transient host failure preserves project identity");
  assert(DynamicTime.uiApi.view().state, "foco", "transient host failure suspends tracking safely");
  assert(DynamicTime.uiApi.view().total, 10000, "host failure does not credit unconfirmed time");
  sim.advance(90000);
  await sim.fireTimer(3000);
  assert(DynamicTime.uiApi.view().total, 10000, "long host failure gap is not credited");
  assert(DynamicTime.uiApi.view().key, key, "project identity survives repeated host failure");
  mock.failActive = false;
  sim.advance(3000);
  await sim.fireTimer(3000);
  assert(DynamicTime.uiApi.view().key, key, "project identity recovers after host returns");
  return { projectPreserved: true, creditedDuringFailure: 0, recovered: true };
}
