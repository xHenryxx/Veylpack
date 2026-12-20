const fs=require('node:fs/promises');
const path=require('node:path');
const {app,session}=require('electron');
module.exports=async function selfTest(win,started,transfer) {
  // Block main-process requests too, not only renderer traffic.
  global.fetch = async () => { throw new Error('Offline packaged verification'); };
  const output=path.join(app.getPath('userData'),'verification');
  await fs.mkdir(output,{recursive:true});
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const run=code=>win.webContents.executeJavaScript(code,true);
  const until=async(check,label)=>{for(let i=0;i<200;i++){if(await check())return;await sleep(100);}throw Error('Timed out: '+label);};
  const errors=[];
  win.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
  try {
    await until(()=>run(`!!document.querySelector('.app-tab')`).catch(()=>false),'interface');
    await run(`document.querySelectorAll('.app-tab')[0].click()`);
    await until(()=>run(`document.querySelectorAll('.pack-product-tile').length>0`),'product catalog');
    const startupMs=Date.now()-started;
    const mode=await run('document.documentElement.dataset.operation');
    await transfer;
    const storage=await run('window.electronAPI.getLibraryStats().then(s=>s.storage)');
    if(!storage?.bytes||!storage.runtime||!storage.allocated)throw Error('Windows allocation report unavailable');
    await run("window.electronAPI.operationMode('speed')");
    await run("window.electronAPI.operationMode('performance')");
    await run("window.electronAPI.operationMode("+JSON.stringify(mode)+")");
    const before=await run(`window.electronAPI.readSession().then(s=>s?.cards?.length||0)`);
    await run(`document.querySelectorAll('.app-tab')[0].click()`);await sleep(400);
    await run(`{const tile=[...document.querySelectorAll('.pack-product-tile')].find(e=>e.querySelector('.pack-caption')?.textContent==='Legend of Blue Eyes White Dragon'&&e.querySelector('.pack-counter-input'));if(!tile)throw Error('Missing core set');tile.querySelector('.pack-counter-input').parentElement.querySelectorAll('button')[1].click();}`);await sleep(100);
    await run(`[...document.querySelectorAll('.packs-open-btn')].find(b=>b.textContent.startsWith('Open')).click()`);await until(()=>run(`window.electronAPI.readSession().then(s=>(s?.cards?.length||0)>=${before+9})`),'pack opening');
    const after=await run(`window.electronAPI.readSession().then(s=>s?.cards?.length||0)`);if(after-before!==9)throw Error('Expected nine opened cards');
    await until(()=>run(`Array.from(document.querySelectorAll('.card-grid img')).filter(i=>i.complete&&i.naturalWidth>0).length>=9`),'grid images');
    const images=await run(`Array.from(document.querySelectorAll('.card-grid img')).filter(i=>i.complete&&i.naturalWidth>0).length`);
    await fs.writeFile(path.join(output,'exe.png'),(await win.webContents.capturePage()).toPNG());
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
      await run(`window.electronAPI.languageActivate('it')`);await sleep(250);
      const image=await run(`window.electronAPI.localizedImage({code:'it',id:46986414,artId:46986414})`);if(!image)throw Error('Packaged native renderer failed');
      const decoded=await run(`new Promise(resolve=>{const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight});image.onerror=()=>resolve(null);image.src=${JSON.stringify(image)};})`);if(!decoded||decoded.width!==650)throw Error('Localized image failed to decode');
      const spright=await run(`window.electronAPI.localizedImage({code:'it',id:54498517,artId:54498517})`);
      if(!spright)throw Error('Gigantic Spright failed to render');
      localization={spright,language:await run(`document.documentElement.lang`),image,decoded};await fs.writeFile(path.join(output,'localized.png'),(await win.webContents.capturePage()).toPNG());await run(`window.electronAPI.languageActivate('en')`);
    }
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({mode,bytes:storage.bytes,allocated:storage.allocated,portable:storage.portable,localization,edison,packaged:app.isPackaged,startupMs,before,after,openedNine:after-before===9,images,offline:true,errors},null,2));
    await sleep(500);
  } catch(e) {await fs.writeFile(path.join(output,'grid.json'),JSON.stringify({errors,grid:await run(`[...document.querySelectorAll('.card-grid img')].map(i=>[i.src,i.naturalWidth])`)}));await fs.writeFile(path.join(output,'error.txt'),e.stack);await fs.writeFile(path.join(output,'error-ui.txt'),await run(`document.body.innerText`).catch(()=>''));app.exit(1);return;}
  app.exit();
};
