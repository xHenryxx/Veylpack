const {mergeCards,readSupplement,findRoot,readHistorical,readHistoricalLocations}=require('./desktop/supplemental.cjs');
const { app, BrowserWindow, shell, ipcMain, dialog, protocol, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { DataCache, atomicWrite } = require('./desktop/cache');
const {officialRevision,fetchGenesysLines}=require('./desktop/banlist-dates.cjs');
const gpuPreference=require('./desktop/gpu.cjs').configure(app);
// Keep Chromium's blocklist and the
// diagnostic fallback for drivers that corrupt scaled textures.
if(process.env.VEYLPACK_SOFTWARE_RASTER==='1')app.commandLine.appendSwitch('disable-gpu-rasterization');
const {chooseProfile,maintain,cleanCache,previousBuilds} = require('./desktop/profile.cjs');
const local = process.env.LOCALAPPDATA || app.getPath('appData');
// Preview installers must never migrate, update or uninstall a stable profile.
const preview=app.isPackaged&&require('./package.json').veylpackChannel==='preview';
const customProfile=process.env.YGO_PROFILE||(preview?path.join(local,'Veylpack Preview','profile'):undefined);
if(preview&&customProfile)fs.mkdirSync(customProfile,{recursive:true});
let profile;
try {
  profile = customProfile || chooseProfile(local);
} catch (error) {
  dialog.showErrorBox('Veylpack', 'Close the previous version and try again. Your original data is still available.\n'+error.message);
  process.exit(1);
}
const profileMode = () => {
  try { return fs.readFileSync(path.join(profile,'mode'),'utf8').trim()==='speed'?'speed':'performance'; }
  catch { return require('os').availableParallelism()<=4?'speed':'performance'; }
};
let mode = profileMode();
app.commandLine.appendSwitch('disk-cache-size',String(64*1024*1024));
app.commandLine.appendSwitch('media-cache-size',String(16*1024*1024));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
let catalogCards;
let dataCache,languages,prints;
const catalogReady=Promise.withResolvers();
const interfaceReady=Promise.withResolvers();
const onCatalog=(name,handler)=>ipcMain.handle(name,async(...args)=>{
  await catalogReady.promise;
  return handler(...args);
});
const hardware=require('./desktop/hardware.cjs');
const {LanguageStore}=require('./desktop/localization/store.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'ygo-data', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let mainWindow;let startupWindow;
let sessionWrites = Promise.resolve();
const benchmarking=process.argv.includes('--benchmark')&&!process.env.YGO_SELF_TEST;
let closing = false;
const startupStarted = Date.now();
const instanceLock = app.requestSingleInstanceLock();
if (!instanceLock) app.quit();
app.on('second-instance', () => {
 if(startupWindow){startupWindow.window.focus();return;}
 if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } });

const safeJoin = (baseDir, ...parts) => {
  const target = path.normalize(path.join(baseDir, ...parts));
  const normalizedBase = path.normalize(baseDir + path.sep);
  if (!target.startsWith(normalizedBase) && target !== path.normalize(baseDir)) {
    throw new Error('Invalid path');
  }
  return target;
};

const getBuildDir = () => path.join(__dirname, 'frontend', 'dist');
const getUserDataDir = () => path.join(app.getPath('userData'), 'ygo-data');
const getSeedDataDir = () => process.env.YGO_TEST&&!app.isPackaged ? path.join(__dirname,'frontend','build','data') : path.join(getBuildDir(),'data');
function startupLanguage(){
 const code=readJsonSafe(path.join(profile,'ygo-data','languages','state.json'),{}).active;
 return ['it','fr','pt','de'].includes(code)?code:'en';
}
const updater=require('./desktop/updater.cjs');
const builtInMedia=path.join(__dirname,'public-media');
const mediaPath=file=>safeJoin(builtInMedia,file);
const getSeedPacksSettingsDir = () => path.join(getBuildDir(), 'packs_settings');
const getDynamicBanlistDir = () => path.join(app.getPath('userData'), 'dynamic-banlists');

const readJsonSafe = (filePath, fallback) => {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    console.warn('JSON non leggibile:', filePath, error.message);
    return fallback;
  }
};

const normalizePayloadArray = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.cards)) return payload.cards;
  if (Array.isArray(payload?.products)) return payload.products;
  return [];
};

const resolveDataFile = (type, filename) => {
  const cleanName = path.basename(String(filename || ''));
  const userDir = getUserDataDir();
  const seedDir = getSeedDataDir();

  const userPath = safeJoin(userDir, type, cleanName);


  const seedPath = safeJoin(seedDir, type, cleanName);
  // The packaged English faces already have a clean lower frame. An older
  // downloaded JPEG can otherwise shadow them for the lifetime of a profile.
  if (type==='cards' && fs.existsSync(seedPath)) return seedPath;
  if (fs.existsSync(userPath)) return userPath;
  if (type!=='cards' && fs.existsSync(seedPath)) return seedPath;

  return null;
};

async function face(url,material=false){
 await catalogReady.promise;
 const id=url.pathname.slice(1,-4),code=url.searchParams.get('lang')||'en';
 try{
  const result=await prints?.read(id,code,material);
  if(result)return result;
 }catch(error){
  if(!resolveDataFile('cards',id+'.jpg'))throw error;
 }
 const file=resolveDataFile('cards',id+'.jpg');
 if(file)return fsp.readFile(file);
}
function registerLocalDataProtocol() {
 const missing=()=>new Response(null,{status:404});
 const local=file=>file?require('electron').net.fetch(require('node:url').pathToFileURL(file).href):missing();
 protocol.handle('ygo-data',async request=>{
  try{
   const url=new URL(request.url),type=url.hostname,name=decodeURIComponent(url.pathname.slice(1));
   if(type==='media'&&/^(?:back\.webp|marks\.png|limits\/(?:forbidden|[1-9]\d?|100)\.png|icons\/[\w-]+\/[\p{L}\w -]+\.png)$/u.test(name))return local(mediaPath(name));
   if(type==='cards'&&/^\d+\.jpg$/.test(name)){
    const bytes=await face(url);
    return bytes?new Response(bytes,{headers:{'Content-Type':'image/jpeg'}}):missing();
   }
   if((type==='covers'&&/^[a-f0-9]{20}\.webp$/.test(name))||(type==='products'&&/^[\w.-]+\.jpg$/.test(name))){
    await catalogReady.promise;
    const file=resolveDataFile(type,name)||await dataCache?.lookup?.(type+'/'+name);
    return local(file);
   }
  }catch(error){console.warn('Asset unavailable',error.message);}
  return missing();
 });
}

function createWindow() {
  const initialBounds = process.env.YGO_TEST ? {width:1400,height:900} : screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    ...initialBounds,
    minWidth: 560,
    minHeight: 400,
    show: false,
    opacity: process.env.YGO_TEST ? 1 : 0,
    title: preview?'Veylpack Preview':'Veylpack',
    autoHideMenuBar: true,
    backgroundColor: '#17172a',
    webPreferences: {
      spellcheck:false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
    icon: path.join(__dirname, 'assets', 'icon.png'),
  });

  mainWindow.setMenu(null);
  mainWindow.on('close', event => {
    if (closing || process.env.YGO_TEST) return;
    event.preventDefault();
    mainWindow.webContents.send('prepare-close');
  });
  // Establish final geometry before React measures any responsive layout.
  if (!process.env.YGO_TEST) { mainWindow.maximize(); mainWindow.hide(); }
  let revealed = false;
  const reveal = () => {
    if (revealed || mainWindow.isDestroyed()) return;
    revealed = true;
    mainWindow.setOpacity(1);
    mainWindow.show();
    if (!process.env.YGO_TEST) mainWindow.webContents.setBackgroundThrottling(true);
    startupWindow?.finish();startupWindow=null;
  };
  ipcMain.on('interface-ready', event => {
    if (event.sender === mainWindow.webContents){reveal();interfaceReady.resolve(Date.now());updater.acknowledge().catch(console.warn);}
  });
  if (process.env.YGO_TEST) mainWindow.once('ready-to-show', reveal);

  startupWindow?.emit({phase:'graphics'});
  mainWindow.loadFile(path.join(getBuildDir(), 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== require('url').pathToFileURL(path.join(getBuildDir(), 'index.html')).href) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) shell.openExternal(url);
    }
  });
}

const cleanName = (name = '') => String(name).replace(/\r?\n/g, ' ').trim();
const withHeader = (title, body, stamp) => [`!${title}`, `# updatedAt=${stamp}`, body.trim(), ''].join('\n');

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Errore fetch ${url}: ${res.status}`);
  return res.json();
}

function generateLfList(title, cards, banField, stamp) {
  const forbidden = [];
  const limited = [];
  const semi = [];

  for (const card of cards || []) {
    const status = card?.banlist_info?.[banField];
    const name = cleanName(card?.name);
    if (!name || !status) continue;
    if (status === 'Forbidden') forbidden.push(name);
    else if (status === 'Limited') limited.push(name);
    else if (status === 'Semi-Limited') semi.push(name);
  }

  return withHeader(title, [
    '#forbidden',
    ...forbidden.sort(),
    '',
    '#limited',
    ...limited.sort(),
    '',
    '#semi-limited',
    ...semi.sort(),
  ].join('\n'), stamp);
}

async function updateDynamicBanlists() {
  const outDir = getDynamicBanlistDir();
  await fsp.mkdir(outDir, { recursive: true });

  const metaPath = path.join(outDir, 'meta.json');
  const oldMeta = readJsonSafe(metaPath, { lastChecked: {} });
  const stamp = new Date().toISOString();

  const configs = [
    { key: 'GENESYS', file: 'GENESYS.txt', url: 'https://db.ygoprodeck.com/api/v7/cardinfo.php?format=genesys' },
    { key: 'MODERN', file: 'MODERN.txt', url: 'https://db.ygoprodeck.com/api/v7/cardinfo.php?format=tcg' },
  ];

  const banlists = {};
  const lastChecked = { ...(oldMeta.lastChecked || {}) };

  for (const cfg of configs) {
    const filePath = path.join(outDir, cfg.file);
    try {
      const json = cfg.key==='GENESYS'?null:await fetchJson(cfg.url);
      let content = '';
      if (cfg.key === 'GENESYS') {
        const lines = await fetchGenesysLines();
        content = withHeader('GENESYS', lines.join('\n'), stamp);
      } else if (cfg.key === 'MASTER_DUEL') {
        content = generateLfList('MASTER DUEL', json.data || [], 'ban_tcg', stamp);
      } else {
        content = generateLfList('MODERN', json.data || [], 'ban_tcg', stamp);
      }

      if(content.split(/\r?\n/).filter(line=>line.trim()&&!/^[#!]/.test(line)).length<10)throw Error('Banlist incompleta: mantengo la copia locale');
      const revision=await officialRevision(cfg.key).catch(()=> '');
      if(revision)content='# effectiveDate='+revision+'\n'+content;
      let old = '';
      try { old = await fsp.readFile(filePath, 'utf8'); } catch {}
      if(!revision){const oldDate=old.match(/^# effectiveDate=(.*)$/m);const body=t=>t.replace(/^# (?:effectiveDate|updatedAt)=.*$/gm,'').trim();if(oldDate&&body(old)===body(content))content='# effectiveDate='+oldDate[1]+'\n'+content;}
      const stripDate = (text) => String(text).replace(/^#\s*updatedAt=.*$/m, '# updatedAt=<ignored>').trim();
      if (stripDate(old) !== stripDate(content)) {
        await atomicWrite(filePath, content);
      }
      lastChecked[cfg.key] = stamp;
      banlists[cfg.key] = content;
    } catch (error) {
      console.warn(`Banlist ${cfg.key}: impossibile aggiornare, uso cache`, error.message);
      try { const cached=await fsp.readFile(filePath,'utf8');if(cached.split(/\r?\n/).filter(line=>line.trim()&&!/^[#!]/.test(line)).length>=10)banlists[cfg.key]=cached; } catch {}
    }
  }

  await atomicWrite(metaPath, JSON.stringify({ lastChecked }, null, 2));
  return { banlists, lastChecked };
}

app.whenReady().then(async () => {
  if (!instanceLock) return;
  const language=startupLanguage();
  const selfTest=process.env.YGO_SELF_TEST==='1';
  const publicTest=selfTest&&process.env.VEYLPACK_PUBLIC_TEST==='1';
  if(!process.env.YGO_TEST)startupWindow=require('./desktop/splash.cjs')(language);
  hardware.detect(app,gpuPreference).catch(console.warn);
  let release;
  if(startupWindow&&!customProfile&&!selfTest&&!benchmarking&&updater.eligible(app)){
    const result=await updater.start({
      current:app.getVersion(),folder:updater.updates(),portable:process.env.VEYLPACK_PORTABLE,
      language,emit:startupWindow.emit,choose:startupWindow.choose
    });
    if(result.quit){app.quit();return;}
    release=result.release;
  }
  delete process.env.VEYLPACK_ROLLBACK;
  const first=!fs.existsSync(path.join(getUserDataDir(),'cards.json'));
  const libraryStage={phase:first?'initial':'library'};
  startupWindow?.emit(libraryStage);
  if (!customProfile && previousBuilds(profile).length) {
    await maintain(profile).catch(error=>console.warn('Legacy assets retained',error.message));
  }
  dataCache = new DataCache(getUserDataDir(), getSeedDataDir(), status => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('cache-status', status);
  });
  if(selfTest&&!publicTest)global.fetch=async()=>{throw new Error('Offline packaged verification');};
  let library;
  // Share the authenticated check with the catalog, including offline launches.
  const remote=Promise.resolve(release);
  registerLocalDataProtocol();
  createWindow();
  let preparing=true;
  mainWindow.webContents.once('dom-ready',()=>{if(preparing)startupWindow?.emit(libraryStage);});
  if((!process.env.YGO_TEST&&(!selfTest||publicTest))||process.env.VEYLPACK_COMPILED_TEST){
    const central=require('./desktop/library.cjs'),bundled=require('./desktop/content.json');
    dataCache.central=true;
    const start=check=>central.bootstrap(getUserDataDir(),s=>dataCache.emit(s),bundled,check);
    try{
      library=await start(remote);
    }catch(error){
      console.warn('Using installed catalog',error.message);
      library=await start().catch(e=>{console.warn(e.message);});
    }
    if(library){dataCache.lookup=library.ensure;prints=library.prints;}
    else dataCache.emit({phase:'offline'});
  }
  languages=new LanguageStore(getUserDataDir(),status=>{
   for(const win of BrowserWindow.getAllWindows())if(!win.isDestroyed())win.webContents.send('language-status',status);
   const item=status.languages.find(l=>l.job?.phase==='downloading');
   if(item&&item.job.total)dataCache.emit({phase:'transfer',code:item.code,completed:item.job.received,total:item.job.total,coverReady:false});
   else if(dataCache.status.phase==='transfer')dataCache.emit({phase:status.languages.some(l=>l.job?.phase==='error')?'partial':'complete',failures:1,coverReady:false});
  });
  preparing=false;
  startupWindow?.emit({phase:'collection'});
  const cardsLoaded=dataCache.read('cards.json');
  languages.prints=prints;
  await languages.init();
  catalogCards=await cardsLoaded;
  await languages.setCatalog(new Map(normalizePayloadArray(catalogCards).map(c=>[c.id,c])));
  if(library){
    dataCache.transfer=library.finish(languages).then(()=>dataCache.emit({phase:'complete',coverReady:true}),
      error=>{console.warn(error.message);dataCache.emit({phase:'partial',failures:1,coverReady:true});});
  }
  setTimeout(async()=>{
    try{
      await cleanCache(getUserDataDir());
      await dataCache.transfer;
      await require('./desktop/profile.cjs').retireGenerated(getUserDataDir(),prints);
    }catch(error){console.warn(error);}
  },12000);
  catalogReady.resolve();
  startupWindow?.emit({phase:'starting'});
  if(benchmarking){
    interfaceReady.promise.then(async interactive=>{
      await dataCache.transfer;
      const out=path.join(app.getPath('downloads'),'Veylpack-benchmark-'+Date.now()+'.json');
      const r=await require('./desktop/benchmark.cjs')(mainWindow,out,startupStarted,interactive);
      await dialog.showMessageBox(mainWindow,{message:r.completed?'Veylpack benchmark ✓':'Benchmark incomplete',detail:out});
      // The collection visible during a benchmark is synthetic.
      closing=true;
      app.quit();
    });
  }
  if (process.env.YGO_SELF_TEST === '1') require('./desktop/self-test')(mainWindow, startupStarted,dataCache.transfer);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  return result.filePaths[0] || '';
});

ipcMain.handle('save-deck-file', async (event, { content, deckPath, deckName }) => {
  if (typeof content !== 'string' || content.length > 10000000 || !path.isAbsolute(deckPath)) throw new Error('Invalid save data');
  const name = String(deckName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 120);
  if (!name) throw new Error('Invalid deck name');
  const filePath = safeJoin(deckPath, `${name}.ydk`);
  await atomicWrite(filePath, content);
  return filePath;
});

ipcMain.handle('get-platform', () => process.platform);

ipcMain.handle('read-pack-setting-file', async (event, filename) => {
  const clean = path.basename(String(filename || ''));
  if (!clean.endsWith('.txt')) return '';
  const filePath = safeJoin(getSeedPacksSettingsDir(), clean);
  if (!fs.existsSync(filePath)) return '';
  return fs.readFileSync(filePath, 'utf8');
});

onCatalog('read-ygo-offline-data', async () => {
  const userDir = getUserDataDir();
  const seedDir = getSeedDataDir();

  const cardsPayload = catalogCards;
  const productsPayload = await dataCache.read('products.json');
  const cards = mergeCards(normalizePayloadArray(cardsPayload),readSupplement(seedDir),readSupplement(userDir));
  const products = normalizePayloadArray(productsPayload);

  return {
    cards,
    editions:require('./desktop/editions.cjs').client(userDir,{}),
    products,
    meta: {
      cardsUpdatedAt: cardsPayload?.updatedAt || cardsPayload?.meta?.updatedAt || null,
      productsUpdatedAt: productsPayload?.updatedAt || productsPayload?.meta?.updatedAt || null,
      cardCount: cards.length,
      productCount: products.length,
      dataDir: userDir,
      seedDir,
    },
  };
});

ipcMain.handle('get-ygo-data-url', async (event, type, filename) => {
  const clean = path.basename(String(filename || ''));
  if (!['cards', 'products'].includes(type) || !clean) return '';
  return `ygo-data://${type}/${encodeURIComponent(clean)}`;
});

ipcMain.handle('open-ygo-data-folder', async () => {
  const dir = customProfile || path.dirname(profile);
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return dir;
});

ipcMain.handle('update-dynamic-banlists', async () => updateDynamicBanlists());
onCatalog('retry-catalog',()=>{
 if(!prints){app.relaunch();app.quit();return;}
 return languages.resume();
});
ipcMain.handle('cache-status', () => dataCache?.status);
onCatalog('product-images', async () => {
  const files = new Set();
  for(const root of [getSeedDataDir(),getUserDataDir()]) {
    for(const cover of await fsp.readdir(path.join(root,'covers')).catch(()=>[]))if(/^[a-f0-9]{20}\.webp$/.test(cover))files.add(cover);
    const names = await fsp.readdir(path.join(root,'products')).catch(()=>[]);
    for(const name of names) if(/\.(jpg|jpeg|png|webp)$/i.test(name)) files.add(name);
  }
  return [...files];
});
ipcMain.handle('read-session', async () => {
 if(!benchmarking)return require('./desktop/cache').readJson(path.join(getUserDataDir(), 'session.json'), null);
 await catalogReady.promise;
 const foil=['Ultra Rare','Quarter Century Secret Rare','Secret Rare','Millennium Rare','Super Rare','Rare','Gold Rare','Ultimate Rare','Starlight Rare'];
 const cards=normalizePayloadArray(catalogCards).slice(200,350).map((c,i)=>({...c,effect:c.desc,image:'ygo-data://cards/'+c.card_images[0].id+'.jpg',rarity:foil[i%foil.length],uid:'bench-'+i,count:1}));
 return {version:1,cards,deck:[],extraDeck:[],manualPool:true};
});
ipcMain.handle('save-session', async (_event, state) => {
  if(benchmarking)return;
  const serialized = JSON.stringify(state);
  if (serialized.length > 100000000) throw new Error('Session is too large');
  sessionWrites = sessionWrites.catch(() => {}).then(() => atomicWrite(path.join(getUserDataDir(), 'session.json'), serialized));
  await sessionWrites;
});
ipcMain.handle('finish-close', async () => { await Promise.all([sessionWrites,modeChange.catch(()=>{})]); closing = true; mainWindow.close(); });

ipcMain.handle('support',()=>shell.openExternal('https://ko-fi.com/xhenryx'));
ipcMain.on('startup-options',event=>{
  event.returnValue={mode,diagnostic:!!(process.env.YGO_TEST||process.env.YGO_SELF_TEST||process.argv.includes('--benchmark')),downloads:app.getPath('downloads'),hardware:hardware.info(),language:languages?.state.active||startupLanguage(),media:fs.existsSync(mediaPath('icons')),back:fs.existsSync(mediaPath('back.webp')),marks:fs.existsSync(mediaPath('marks.png'))};
});
let modeChange=Promise.resolve();
ipcMain.handle('operation-mode',(_event,value)=>{
  if(!['speed','performance'].includes(value))throw Error('Invalid operating profile');
  modeChange=modeChange.catch(()=>{}).then(async()=>{
    await atomicWrite(path.join(profile,'mode'),value);
    mode=value;
    return mode;
  });
  return modeChange;
});
let libraryStatsJob;
onCatalog('library-stats', async()=>{
 if(libraryStatsJob)return libraryStatsJob;
 libraryStatsJob=(async()=>{
  const cards=mergeCards(normalizePayloadArray(catalogCards),readSupplement(getSeedDataDir()),readSupplement(getUserDataDir())),products=normalizePayloadArray(await dataCache.read('products.json'));
  const storage=await require('./desktop/localization/storage.cjs').inventory(customProfile || path.dirname(profile),{
    runtime:app.isPackaged?path.dirname(process.execPath):null,
    portable:process.env.VEYLPACK_PORTABLE,
    helper:app.isPackaged?path.join(process.resourcesPath,'Storage.exe'):null
  });
  const manifest=readJsonSafe(path.join(getUserDataDir(),'manifest.json'),{});
  return {cards:cards.length,products:products.length,bytes:storage.bytes,storage,checkedAt:manifest.checkedAt||null};
 })();try{return await libraryStatsJob;}finally{libraryStatsJob=null;}
});

ipcMain.handle('open-deck-folder',async(_event,folder)=>{if(typeof folder!=='string'||!fs.existsSync(folder)||!fs.statSync(folder).isDirectory())return 'Folder unavailable';return shell.openPath(path.resolve(folder));});
ipcMain.handle('supplement-historical',async(_event,{folder,requests=[]}={})=>{
 try{const base=normalizePayloadArray(await dataCache.read('cards.json'));const {roots,found,errors}=readHistoricalLocations(folder,base,requests);if(!roots.length)return {error:'Automatic locations unavailable. Locate an EDOPro folder.'};const dir=getUserDataDir();fs.mkdirSync(path.join(dir,'cards'),{recursive:true});for(const item of found){if(item.image){const filename=path.basename(item.image);fs.copyFileSync(item.image,path.join(dir,'cards',filename));item.card.local_image=`ygo-data://cards/${filename}`;}}
 const cards=mergeCards(readSupplement(dir),found.map(item=>item.card));await atomicWrite(path.join(dir,'supplemental-cards.json'),JSON.stringify({data:cards}));return {count:found.length,roots,error:found.length?'':'No reliable historical versions found for these entries.'};}catch(error){return {error:'EDOPro database unavailable: '+error.message};}
});

onCatalog('language-status',()=>languages.status());
onCatalog('language-data',()=>languages.data());
onCatalog('language-activate',(_e,code)=>languages.activate(code));
onCatalog('language-install',(_e,code)=>{
 if(dataCache.central&&!prints)throw Error('Connect to install the catalog first');
 languages.install(code).catch(()=>{});return true;
});
onCatalog('language-remove',(_e,code)=>languages.remove(code));
onCatalog('language-cancel',(_e,code)=>languages.cancel(code));

// Only existing card assets are exposed, never an arbitrary renderer path.
ipcMain.handle('opening-surface',async(_event,src)=>{
 if(typeof src!=='string'||src.length>200)return null;
 let file;
 if(src==='ygo-data://media/back.webp')file=mediaPath('back.webp');
 else {
  const match=/^ygo-data:\/\/(?:(covers)\/([a-f0-9]{20}\.webp)|(products)\/([\w.-]+\.jpg))$/.exec(src);
  if(!match)return null;
  await catalogReady.promise;
  const type=match[1]||match[3],name=match[2]||match[4];
  file=resolveDataFile(type,name)||await dataCache?.lookup?.(type+'/'+name);
 }
 if(!file||!fs.existsSync(file)||(await fsp.stat(file)).size>8*1024*1024)return null;
 return fsp.readFile(file);
});
ipcMain.handle('foil-atlas',async()=>{
 const file=mediaPath('marks.png');
 if((await fsp.stat(file)).size>8*1024*1024)throw Error('Oversized material atlas');
 return fsp.readFile(file);
});
ipcMain.handle('foil-source',async(_event,src)=>{
 const url=new URL(src);
 if(url.protocol==='ygo-data:'&&url.hostname==='cards'&&/^\/\d+\.jpg$/.test(url.pathname)){
  const source=await face(url,true);
  if(source)return source;
 }
 throw Error('Unsupported card image');
});
ipcMain.handle('hardware-info',()=>hardware.info());
