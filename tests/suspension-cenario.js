async () => {
  const { action, counter, tick, advance, fireTimer, visibility, sleep, awake, assert } = sim;
  const total = () => DynamicTime.uiApi.view().total;

  action("Iniciar");
  await tick(10000);
  counter("contando", 10000);

  visibility(true);
  counter("foco", 10000);
  advance(120000);
  await fireTimer();
  counter("foco", 10000);
  visibility(false);
  counter("foco", 10000);

  let resumedAfterSamples = 0;
  for (let seconds = 1; seconds <= 8; seconds++) {
    mock.positions.A = seconds;
    await tick(1000);
    resumedAfterSamples = seconds;
    if (DynamicTime.uiApi.view().state === "contando") break;
    counter("foco", 10000);
  }
  assert(resumedAfterSamples <= 8, true, "bounded playback resume observation");
  counter("contando", 10000);
  mock.positions.A = resumedAfterSamples + 1;
  await tick(1000);
  counter("contando", 11000);

  action("Pausar");
  visibility(true);
  sleep();
  advance(90000);
  await fireTimer();
  awake();
  visibility(false);
  counter("manual", 11000);
  for (let seconds = resumedAfterSamples + 2; seconds <= resumedAfterSamples + 6; seconds++) {
    mock.positions.A = seconds;
    await tick(1000);
  }
  counter("manual", 11000);
  assert(total(), 11000, "manual pause never auto-resumes after play");
  action("Retomar");
  counter("contando", 11000);
  return { resumedAfter: "120s hidden gap", playbackSamples: resumedAfterSamples, noGapCredit: true, manualStillPaused: true };
}
