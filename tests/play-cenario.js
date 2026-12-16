async () => {
  const { action, counter, assert, project, tick, saved, checkpoint } = sim;
  const move = async (value, ms = 1000) => {
    mock.positions[sim.active] = value;
    await tick(ms);
  };
  const option = document.querySelector('[role=menuitemcheckbox]');
  const menu = document.querySelector('.dt-icon-btn');
  function setting(on) {
    if (menu.getAttribute("aria-expanded") !== "true") menu.click();
    if (option.getAttribute("aria-checked") !== String(on)) option.click();
    assert(option.getAttribute("aria-checked"), String(on), "menu check");
    menu.click();
  }

  assert(DynamicTime.uiApi.view().resumeOnPlay, false, "off on empty and legacy data");
  action("Iniciar");
  await move(0, 10000);
  counter("contando", 10000);
  await project("B");
  setting(true);
  for (let i = 30; i < 36; i++) await move(i);
  counter("aguardando", 0);
  action("Iniciar");
  await tick(6000);
  counter("contando", 6000);
  await project("A");
  assert(DynamicTime.uiApi.view().awaitingPlay, true, "A authorized");
  assert(document.querySelector(".dt-main-btn").getAttribute("aria-label"), "Retomar", "manual fallback");
  for (const val of [0, 23, 23, 0.1, 0.3, 0.2, 18, 5]) await move(val);
  counter("aguardando", 10000);
  for (const val of [6, 7, 8, 9]) {
    mock.hidden = true;
    await move(val);
  }
  mock.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  counter("aguardando", 10000);
  await move(10);
  await move(11);
  mock.sequence.A = "nova-sequencia";
  await move(12);
  await move(13);
  await move(14);
  counter("aguardando", 10000);
  await move(15);
  counter("contando", 10000);
  await move(16);
  counter("contando", 11000);
  action("Pausar");
  await project("B");
  await move(36);
  counter("aguardando", 6000);
  await project("A");
  for (const val of [17, 18, 19, 20, 21]) await move(val);
  counter("manual", 11000);
  action("Retomar");
  await move(22);
  counter("contando", 12000);
  await project("B");
  setting(false);
  for (const val of [80, 81, 82, 83, 84, 85]) await move(val);
  counter("aguardando", 6000);
  setting(true);
  await move(86);
  await move(87);
  await move(88);
  await move(89);
  counter("contando", 6000);
  await move(90);
  counter("contando", 7000);
  await saved();
  const disk = checkpoint();
  assert(disk.resumeOnPlay, true, "preference serialized");
  assert(DynamicTime.app.counter.data.version, 1, "history schema version preserved");
  return { A: 12000, B: 7000, waits: "jump/scrub, hidden, sequence change, manual pause, disabled, new project" };
}
