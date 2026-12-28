async () => {
  const {app,uiApi}=DynamicTime;
  const {assert,size,frame}=sim;
  const key=uiApi.view().key;
  const doc=worked=>JSON.stringify({version:1,projects:{[key]:{days:{"2025-01-01":{worked}}}}});
  const main="dados.json", backup="dados.bak.json";
  const files={ [main]:doc(60000), [backup]:doc(30000) };
  let faults=1;
  const fs={
    async read(n){ if(n===main && faults-->0) throw Error("busy"); return files[n] ?? null; },
    async exists(n){return n in files;},
    async write(n,t){files[n]=t;},
    async rename(a,b){ files[b]=files[a]; delete files[a]; return true; }
  };
  const create=()=>new app.persistence.constructor(fs);
  const normal=create();
  const {data}=await normal.load();
  normal.bind(()=>data);
  await normal.saveNow();
  await normal.saveNow();
  for(const name of [main,backup]){
    assert(JSON.parse(files[name]).projects[key].days["2025-01-01"].worked,60000,"retry retained newer history");
  }
  files[main]=doc(null);
  const corrupt=create();
  const recovered=await corrupt.load();
  assert(recovered.source,backup,"null is not zero");
  corrupt.bind(()=>recovered.data);
  await corrupt.saveNow();
  assert(Object.keys(files).some(k=>k.startsWith("dados.corrupt-") && files[k]===doc(null)),true,"invalid principal preserved");
  faults=Infinity;
  const blocked=create();
  const before=JSON.stringify(files);
  await blocked.load();
  blocked.bind(()=>data);
  await blocked.saveNow();
  assert(JSON.stringify(files),before,"blocked store untouched");
  app.persistence=blocked;
  size(110,36);
  await frame();
  app.panel.update();
  assert(app.panel.root.classList.contains("aviso"),true,"warning shown");
  assert(app.panel.saveStatus.textContent,"Sem salvar: falha de leitura","accessible warning");
  assert(app.panel.saveMark.getBoundingClientRect().width>0,true,"warning has width");
  return {preserved:60000, quarantine:true, blocked:true, compactWarning:true};
}
