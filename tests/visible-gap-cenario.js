async () => {
  const { action, counter, tick, advance, fireTimer, assert } = sim;
  action("Iniciar");
  await tick(10000);
  counter("contando", 10000);

  advance(120000);
  await fireTimer();
  counter("foco", 10000);
  for (let sample = 1; sample <= 8; sample++) {
    mock.positions.A = sample;
    await tick(1000);
    if (DynamicTime.uiApi.view().state === "contando") break;
    counter("foco", 10000);
  }
  counter("contando", 10000);
  mock.positions.A = 9;
  await tick(1000);
  assert(DynamicTime.uiApi.view().total, 11000, "visible timer gap adds no missing time");
  return { visibleGap: "120s without visibility/sleep event", stateAfterGap: "foco", playbackResumed: true };
}
