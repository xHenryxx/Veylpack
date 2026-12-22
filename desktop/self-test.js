const fs=require('node:fs/promises');
const path=require('node:path');
const {app,session}=require('electron');
module.exports=async function selfTest(win,started,transfer) {
  const publicTest=process.env.VEYLPACK_PUBLIC_TEST==='1';
  const output=path.join(app.getPath('userData'),'verification');
  await fs.mkdir(output,{recursive:true});
  const offline=()=>{
    global.fetch=async()=>{throw new Error('Offline packaged verification');};
    session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));
  };
  if(!publicTest)offline();
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const run=code=>win.webContents.executeJavaScript(code,true);
  const until=async(check,label)=>{for(let i=0;i<(publicTest?1200:200);i++){if(await check())return;await sleep(100);}throw Error('Timed out: '+label);};
  const errors=[];
  win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
  try {
    await until(()=>run(`!!document.querySelector('.app-tab')`).catch(()=>false),'interface');
    await run(`document.querySelectorAll('.app-tab')[0].click()`);
    await until(()=>run(`document.querySelectorAll('.pack-product-tile').length>0`),'product catalog');
    const startupMs=Date.now()-started;
    const mode=await run('document.documentElement.dataset.operation');
    await fs.writeFile(path.join(output,'startup.json'),JSON.stringify({startupMs,mode}));
    await transfer;
    const libraryMs=Date.now()-started;
    let library=null;
    if(publicTest){
      const dir=path.join(app.getPath('userData'),'ygo-data','library');
      const state=JSON.parse(await fs.readFile(path.join(dir,'state.json')));
      const packs=state.pin.files.filter(p=>/^product-images-/.test(p.file));
      if(!state.complete||!packs.every(p=>state.done.includes(p.sha256)))throw Error('Incomplete library');
      const status=await run('window.electronAPI.languageStatus()');
      const langs=status.languages.filter(l=>l.installed).map(l=>l.code);
      if(!langs.includes('en')||!status.compiled)throw Error('Missing compiled English');
      library={version:state.pin.version,libraryMs,images:packs.length,langs};
      if(process.env.YGO_LOCALIZATION_TEST==='1'&&!langs.includes('it')){
        if(langs.length!==1||status.languages.some(l=>!l.installed&&!l.bytes))throw Error('Incorrect install states');
        await run('document.querySelector(".action-settings").click()');
        await until(()=>run('!!document.querySelector(".language-trigger .flag-en")'),'initial language');
        const requested=Date.now();
        await run('window.electronAPI.languageInstall("it")');
        await until(()=>run('!!document.querySelector(".language-trigger .flag-it")'),'requested language flag');
        library.progressLanguage=await run('document.querySelector(".language-picker").dataset.transfer||document.documentElement.lang');
        if(library.progressLanguage!=='it')throw Error('Incorrect language progress');
        await run('document.querySelector(".settings-panel__close").click()');
        for(let i=0;i<3600;i++){
         const update=await run('window.electronAPI.languageStatus()');
         const it=update.languages.find(l=>l.code==='it');
         if(it.job?.phase==='error')throw Error('Italian transfer failed '+it.job.message);
         if(it.installed&&update.active==='it')break;
         await sleep(500);
        }
        library.italianMs=Date.now()-requested;
        const now=await run('window.electronAPI.languageStatus()');
        if(now.active!=='it'||now.languages.filter(l=>l.installed).length!==2)throw Error('Unexpected locale installation');
        await run('window.electronAPI.languageActivate("en")');
        await until(()=>run('document.documentElement.lang==="en"'),'English restored');
      }
      offline();
    }
    const hashes={};
    const media=path.join(__dirname,'..','public-media');
    async function inspect(dir){
      for(const entry of await fs.readdir(dir,{withFileTypes:true})){
        const source=path.join(dir,entry.name);
        if(entry.isDirectory())await inspect(source);
        else hashes[path.relative(media,source).split(path.sep).join('/')]=require('./distribution.cjs').hash(await fs.readFile(source));
      }
    }
    await inspect(media);
    await fs.writeFile(path.join(output,'artwork.json'),JSON.stringify(hashes));
    const artwork=Object.keys(hashes).filter(f=>!f.startsWith('attributes/')&&!f.endsWith('.json'));
    if(artwork.length!==160)throw Error('Incomplete artwork');
    await run('Promise.all('+JSON.stringify(artwork)+'.map(async file=>{const img=new Image();img.src="ygo-data://media/"+file;await img.decode();if(!img.naturalWidth)throw Error(file);})).then(()=>true)');
    await run('window.electronAPI.foilAtlas().then(bytes=>createImageBitmap(new Blob([bytes],{type:"image/png"}))).then(m=>{if(m.width!==2048)throw Error("Invalid atlas");m.close();})');
    const storage=await run('window.electronAPI.getLibraryStats().then(s=>s.storage)');
    if(!storage?.bytes||!storage.runtime||!storage.allocated)throw Error('Windows allocation report unavailable');
    await run("window.electronAPI.operationMode('speed')");
    await run("window.electronAPI.operationMode('performance')");
    await run("window.electronAPI.operationMode("+JSON.stringify(mode)+")");
    const before=await run(`window.electronAPI.readSession().then(s=>s?.cards?.length||0)`);
    await run(`document.querySelectorAll('.app-tab')[0].click()`);await sleep(400);
    await run(`{const tile=[...document.querySelectorAll('.pack-product-tile')].find(e=>e.querySelector('.pack-caption')?.textContent==='Legend of Blue Eyes White Dragon'&&e.querySelector('.pack-counter-input'));if(!tile)throw Error('Missing core set');tile.querySelector('.pack-counter-input').parentElement.querySelectorAll('button')[1].click();}`);await sleep(100);
    await run(`[...document.querySelectorAll('.packs-open-btn')].find(b=>b.textContent.startsWith('Open')).click()`);await until(()=>run(`window.electronAPI.readSession().then(s=>(s?.cards?.length||0)>=${before+9})`),'pack opening');
    await until(()=>run(`!!document.querySelector('.opening-stage[data-backend],.opening-results')`),'opening stage');
    await run(`document.querySelector('.opening-skip')?.click()`);
    await until(()=>run(`document.querySelectorAll('.reveal-card').length===9`),'opening results');
    if(await run(`!!document.querySelector('.opening-room[data-instant]')&&[...document.querySelectorAll('.reveal-card,.reveal-body')].some(c=>c.getAnimations().some(a=>a.animationName==='turn-in'||a.animationName==='draw-in'))`))throw Error('Skip left a reveal animation running');
    await run(`document.querySelector('.opening-done').click()`);
    const after=await run(`window.electronAPI.readSession().then(s=>s?.cards?.length||0)`);if(after-before!==9)throw Error('Expected nine opened cards');
    await until(()=>run(`Array.from(document.querySelectorAll('.card-grid img')).filter(i=>i.complete&&i.naturalWidth>0).length>=9`),'grid images');
    const images=await run(`Array.from(document.querySelectorAll('.card-grid img')).filter(i=>i.complete&&i.naturalWidth>0).length`);
    await fs.writeFile(path.join(output,'exe.png'),(await win.webContents.capturePage()).toPNG());
    let material=null,visual=null;
    if(publicTest){
      // A detached Sandbox desktop can report reduced motion or lose focus.
      // Test the foreground animation in its normal motion configuration.
      win.show();win.focus();win.webContents.focus();
      const environment=()=>run('({focus:document.hasFocus(),hidden:document.hidden,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches})');
      const initial=await environment();
      win.webContents.debugger.attach();
      await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
      await fs.writeFile(path.join(output,'conditions.json'),JSON.stringify({initial,foreground:await environment()}));
      await run('document.querySelector(".rarity-reveal:not(.active) input")?.click()');
      await until(()=>run('!!document.querySelector("canvas.material-face[data-backend]")'),'animated material');
      const frame=()=>run('({...Array.from(document.querySelectorAll(".card-grid canvas.material-face[data-backend]")).find(c=>c.checkVisibility({visibilityProperty:true}))?.dataset})');
      await until(async()=>!!(await frame()).inclination,'visible print in deck');
      material=await frame();
      for(let i=0;i<100;i++){
       await sleep(100);
       const next=await frame();
       if(next.material===material.material&&next.inclination&&next.inclination!==material.inclination)break;
       if(i===99)throw Error('Stationary foil '+JSON.stringify({material,next,state:await environment()}));
      }
      await fs.writeFile(path.join(output,'foil.png'),(await win.webContents.capturePage()).toPNG());
      await run('document.querySelector(".rarity-reveal.active input")?.click()');
    }
    let edison=null;
    if(process.env.YGO_IMPORT_TEST_FILE){
      const text=await fs.readFile(process.env.YGO_IMPORT_TEST_FILE,'utf8');const ids=text.split(/\r?\n/).map(s=>s.trim()).filter(s=>/^\d+$/.test(s)).map(Number);const expected=Object.fromEntries([...new Set(ids)].map(id=>[id,ids.filter(n=>n===id).length]));await run(`document.querySelector('.action-import').click()`);await sleep(100);
      await run(`{const transfer=new DataTransfer();transfer.items.add(new File([${JSON.stringify(text)}],'EDISON Lightsworn.ydk',{type:'text/plain'}));document.querySelector('.import-panel').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));}`);await sleep(250);
      await until(()=>run(`!!document.querySelector('.import-confirm')&&!document.querySelector('.import-confirm').disabled`),'import ready');const problems=await run(`document.querySelectorAll('.import-issue').length`);await run(`document.querySelector('.import-confirm').click()`);await until(()=>run(`window.electronAPI.readSession().then(s=>(s?.cards?.length||0)>=${after+70})`),'import commit');
      await run(`Promise.all([...document.querySelectorAll('.card-cell img')].filter(i=>/511003007|511002994|511002993|511002995/.test(i.src)).map(i=>{i.loading='eager';return i.decode().catch(()=>null)}))`);
      const saved=await run(`window.electronAPI.readSession()`);const historical=Object.keys(expected).map(Number).filter(id=>id>500000000).map(id=>({id,copies:saved.cards.filter(c=>Number(c.id)===id).length}));
      edison={total:saved.cards.length,historical,problems,imported:saved.cards.length-after,inputSha256:require('node:crypto').createHash('sha256').update(text).digest('hex')};
      if(edison.imported!==ids.length||Object.entries(expected).some(([id,count])=>saved.cards.filter(c=>String(c.originalImportId)===id).length!==count))throw Error('Import ID/quantity mismatch');

    }
    let localization=null;
    if(process.env.YGO_LOCALIZATION_TEST==='1'){
      const initial=await run(`window.electronAPI.languageData()`);if(initial.code!=='en')throw Error('First launch must be English');
      const start=Date.now();
      await run('window.electronAPI.languageActivate("it")');
      await until(()=>run('document.documentElement.lang==="it"'),'Italian UI');
      const probe=async id=>run('(async()=>{const image=new Image();image.src="ygo-data://cards/'+id+'.jpg?lang=it";await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};})()');
      const decoded=await probe(46986414),spright=await probe(54498517);
      if(decoded.width!==813||decoded.height!==1185||spright.width!==813)throw Error('Invalid offline image');
      localization={spright,language:'it',offlineSwitchMs:Date.now()-start,decoded};
      await fs.writeFile(path.join(output,'localized.png'),(await win.webContents.capturePage()).toPNG());
      await run('window.electronAPI.languageActivate("en")');
    }
    let openingMaterials=[];
    if(!publicTest&&process.env.VEYLPACK_OPENING_TEST){
      const expected=JSON.parse(process.env.VEYLPACK_OPENING_TEST);
      await run('document.querySelectorAll(".app-tab")[0].click()');await sleep(550);
      await run(`[...document.querySelectorAll('.pack-product-tile')].find(t=>t.querySelector('.pack-caption').textContent==='Structure Deck: Studio').click()`);
      await until(()=>run(`document.querySelector('.open-count')?.textContent==='1'`),'selection badge');
      await run(`document.querySelector('.pack-collect').click()`);
      await until(()=>run(`!!document.querySelector('.opening-stage[data-backend],.opening-results')`),'3D carton');
      await run(`document.querySelector('.opening-speed')?.click()`);
      await until(()=>run(`!!document.querySelector('.opening-results')`),'fixed result');
      for(const size of [10,expected.length-10]){
       await until(()=>run(`document.querySelectorAll('.reveal-card').length===${size} && [...document.querySelectorAll('.reveal-card img')].every(i=>i.naturalWidth>0) && [...document.querySelectorAll('.reveal-card canvas')].every(c=>c.dataset.backend)`),'animated opening prints');
       const turnMs=await run(`parseFloat(getComputedStyle(document.querySelector('.reveal-body')).animationDuration)*1000`);
       if(turnMs>(size===10?291:0))throw Error('Reveal pace '+turnMs+' ms');
       openingMaterials.push(...await run(`[...document.querySelectorAll('.reveal-card canvas')].map(c=>c.dataset.material)`));
       if(size===10)await run(`document.querySelector('.opening-step button:last-child').click()`);
      }
      for(const name of expected.slice(0,14))if(!openingMaterials.includes(name))throw Error('Missing opening material '+name+' '+JSON.stringify(openingMaterials));
      await run(`document.querySelector('.reveal-card').click()`);await until(()=>run(`!!document.querySelector('.rg-turn')`),'inspect result');
    }
    if(publicTest&&!before&&!edison)visual=await require('./visual-check.cjs')(win,run,output);
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({mode,visual,openingMaterials,artwork:artwork.length,material,library,bytes:storage.bytes,allocated:storage.allocated,portable:storage.portable,localization,edison,packaged:app.isPackaged,startupMs,before,after,openedNine:after-before===9,images,offline:true,errors},null,2));
    await sleep(500);
  } catch(e) {await fs.writeFile(path.join(output,'grid.json'),JSON.stringify({errors,grid:await run(`[...document.querySelectorAll('.card-grid img')].map(i=>[i.src,i.naturalWidth])`)}));await fs.writeFile(path.join(output,'error.txt'),e.stack);await fs.writeFile(path.join(output,'error-ui.txt'),await run(`document.body.innerText`).catch(()=>''));app.exit(1);return;}
  app.exit();
};
