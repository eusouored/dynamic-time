async () => {
  const {counter, action, tick, size, frame, positions, assert, project, activity} = sim;
  const sizes = [[486,105],[485,105],[600,48],[400,70],[300,60],[220,60],[160,50],
    [110,36],[300,30],[200,160],[260,200],[220,220],[240,320],[360,300]];
  const pure = window.stressPhase === "resize";
  const cycles = pure ? 84 : 420;
  let seed = 9137707;
  function random(max) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed % max;
  }
  const expected={A:{worked:0,idle:0,manual:0,days:{}}, B:{worked:0,idle:0,manual:0,days:{}}};
  const seen=new Set();
  const latency=[];
  const panel=DynamicTime.app.panel;
  const timer=document.querySelector(".dt-time-value");
  const main=document.querySelector(".dt-main-btn");
  const menu=document.querySelector('[aria-label="Mais ações"]');
  const maxLayoutMs=3000;
  let reportOpens=0;
  for (let i=0;i<cycles;i++) {
    if (!pure) {
      const id=i%2 ? "B" : "A";
      await project(id);
      const e=expected[id];
      counter("aguardando",e.worked);
      sim.wall=Date.UTC(2025,0,1+i,12);
      action("Iniciar");
      const work1=1000+1000*random(16);
      const work2=1000+1000*random(12);
      const work3=1000+1000*random(10);
      const idle=1000+1000*random(25);
      const manual=1000+1000*random(45);
      await tick(work1);
      activity();
      await tick(30000+idle);
      counter("inativo",e.worked+work1+30000);
      activity();
      await tick(work2);
      action("Pausar");
      await tick(manual);
      const work=work1+30000+work2+work3;
      e.days[new Date(sim.wall).toISOString().slice(0,10)]={worked:work,idle,manual};
      e.worked+=work;
      e.idle+=idle;
      e.manual+=manual;
      counter("manual",e.worked-work3);
      action("Retomar");
      await tick(work3);
      counter("contando",e.worked);
    }
    const before=performance.now();
    for (let j=0;j<6;j++) size(...sizes[random(sizes.length)]);
    const [w,h]=sizes[(i*5)%sizes.length];
    size(w,h);
    await frame();
    const duration=performance.now()-before;
    if (duration>maxLayoutMs) throw Error("Slow frame " + duration);
    latency.push(duration);
    seen.add(w+"x"+h);
    positions(w,h);
    assert(DynamicTime.app.panel,panel,"same panel instance");
    assert(document.querySelector(".dt-time-value"),timer,"same timer element");
    assert(document.querySelector(".dt-main-btn"),main,"same action element");
    if (!pure && i%7===0 && menu.getClientRects().length) {
      menu.click();
      const label="Ver relatório";
      const item=[...document.querySelectorAll(".dt-menu-item")].find(el=>el.textContent===label);
      assert(Boolean(item&&item.getClientRects().length),true,"report menu visible");
      item.click();
      assert(Boolean(document.querySelector(".dt-rep-row.total")),true,"report populated");
      document.querySelector('.dt-card-head [aria-label="Fechar"]').click();
      assert(panel.card,null,"report closed");
      positions(w,h);
      reportOpens++;
    }
  }
  size(486,105);
  await frame();
  positions(486,105);
  latency.sort((a,b)=>a-b);
  const summary={
    cycles, dimensions:[...seen], sizeWrites:cycles*7+1, reportOpens,
    frameMs:{median:Math.round(latency[Math.floor(cycles/2)]),p95:Math.round(latency[Math.floor(cycles*0.95)]),max:Math.round(latency.at(-1))}
  };
  if (pure) return summary;
  await sim.saved();
  const saved=sim.checkpoint().projects;
  summary.edits=sim.actions;
  summary.timesteps=cycles*5;
  summary.projects={};
  for (const [id,e] of Object.entries(expected)) {
    await project(id);
    counter("aguardando",e.worked);
    const rows=saved["path:c:/sim/"+id.toLowerCase()+".prproj"].days;
    assert(Object.keys(rows).length,Object.keys(e.days).length,id+" day count");
    for (const [day,expectedDay] of Object.entries(e.days)) {
      assert(rows[day].worked,expectedDay.worked,day+" work");
      assert(rows[day].pauses.inatividade,expectedDay.idle,day+" idle");
      assert(rows[day].pauses.manual,expectedDay.manual,day+" manual");
      assert(rows[day].pauses.foco,0,day+" focus");
      assert(rows[day].adjust,0,day+" adjustment");
    }
    const report=DynamicTime.uiApi.report();
    assert(report.totals.pauses,e.idle+e.manual,id+" report pauses");
    assert(report.totals.total,e.worked,id+" report work");
    summary.projects[id]={workedMs:e.worked,idleMs:e.idle,manualMs:e.manual,days:report.rows.length};
  }
  await project("A");
  await sim.saved();
  return summary;
}
