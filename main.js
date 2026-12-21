const {mergeCards,readSupplement,findRoot,readHistorical,readHistoricalLocations}=require('./desktop/supplemental.cjs');
const { app, BrowserWindow, shell, ipcMain, dialog, protocol, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { DataCache, atomicWrite } = require('./desktop/cache');
const {officialRevision,fetchGenesysLines}=require('./desktop/banlist-dates.cjs');
// Avoid corrupted downsampled card textures on affected Windows GPU drivers.
// GPU compositing remains enabled for transitions and foil layers.
app.commandLine.appendSwitch('disable-gpu-rasterization');
const {chooseProfile,maintain,cleanCache,previousBuilds} = require('./desktop/profile.cjs');
const local = process.env.LOCALAPPDATA || app.getPath('appData');
const customProfile = process.env.YGO_PROFILE;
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
let dataCache;let languages;let prepareActive;let imageQueue;let languageCards=new Map();let languageArtCards=new Map();
const {LanguageStore}=require('./desktop/localization/store.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'ygo-data', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let mainWindow;let startupWindow;
let sessionWrites = Promise.resolve();
let closing = false;
const startupStarted = Date.now();
const instanceLock = app.requestSingleInstanceLock();
if (!instanceLock) app.quit();
app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } });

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

function registerLocalDataProtocol() {
  protocol.registerFileProtocol('ygo-data', async (request, callback) => {
    try {
      const rawUrl = new URL(request.url);
      const type = rawUrl.hostname;
      const fileName = decodeURIComponent(rawUrl.pathname.replace(/^\/+/, ''));

      if(type==='media' && /^(?:back\.webp|marks\.png|limits\/(?:forbidden|[1-9]\d?|100)\.png|icons\/[\w-]+\/[\p{L}\w -]+\.png)$/u.test(fileName)){
        callback({path:mediaPath(fileName)});return;
      }
      if(type==='covers'&&/^[a-f0-9]{20}\.webp$/.test(fileName)){
        const cover=await dataCache?.lookup?.('covers/'+fileName).catch(()=>null)
          ||await require('./desktop/covers.cjs').obtain(getUserDataDir(),fileName);
        callback(cover?{path:cover}:{error:-6});return;
      }
      if (!['cards', 'products'].includes(type) || !fileName) {
        callback({ error: -6 });
        return;
      }

      const filePath = resolveDataFile(type, fileName) || await dataCache.ensureImage(type, fileName);
      if (!filePath) {
        callback({ error: -6 });
        return;
      }

      const displayPath=type==='cards'?await dataCache.englishFace(filePath).catch(()=>filePath):filePath;
      callback({ path: displayPath });
    } catch (error) {
      console.warn('Errore protocollo ygo-data:', error.message);
      callback({ error: -2 });
    }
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
    title: 'Veylpack',
    autoHideMenuBar: true,
    backgroundColor: '#17172a',
    webPreferences: {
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
    if(startupWindow&&!startupWindow.isDestroyed())startupWindow.destroy();
    
  };
  ipcMain.on('interface-ready', event => {
    if (event.sender === mainWindow.webContents){reveal();updater.acknowledge().catch(console.warn);}
  });
  if (process.env.YGO_TEST) mainWindow.once('ready-to-show', reveal);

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

const {RenderQueue}=require('./desktop/localization/render-queue.cjs');
app.whenReady().then(async () => {
  if (!instanceLock) return;
  if(!process.env.YGO_TEST){startupWindow=new BrowserWindow({width:560,height:260,frame:false,resizable:false,show:false,backgroundColor:'#17172a',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});startupWindow.once('ready-to-show',()=>startupWindow.show());startupWindow.loadFile(path.join(__dirname,'desktop/startup.html'),{query:{lang:startupLanguage()}});}

  if (!customProfile && previousBuilds(profile).length) {
    await maintain(profile).catch(error=>console.warn('Legacy assets retained',error.message));
  }
  dataCache = new DataCache(getUserDataDir(), getSeedDataDir(), status => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('cache-status', status);
  });
  const selfTest=process.env.YGO_SELF_TEST==='1';
  const publicTest=selfTest&&process.env.VEYLPACK_PUBLIC_TEST==='1';
  if(selfTest&&!publicTest)global.fetch=async()=>{throw new Error('Offline packaged verification');};
  if(!process.env.YGO_TEST&&(!selfTest||publicTest)){
    try{
      const library=await require('./desktop/library.cjs').bootstrap(getUserDataDir(),s=>dataCache.emit(s));
      dataCache.central=true;
      if(library){
        dataCache.lookup=library.ensure;
        dataCache.transfer=library.finish.then(()=>dataCache.emit({phase:'complete',coverReady:true}),
          error=>{console.warn(error.message);dataCache.emit({phase:'partial',failures:1,coverReady:true});}
        ).finally(()=>{dataCache.lookup=null;});
      }
    }catch(error){console.warn('Retaining installed catalog',error.message);}
  }
  languages=new LanguageStore(getUserDataDir(),status=>{for(const win of BrowserWindow.getAllWindows())win.webContents.send('language-status',status);});
  const cardsLoaded=dataCache.read('cards.json');
  if(dataCache.central)languages.restore=code=>require('./desktop/library.cjs').restoreLanguage(getUserDataDir(),code);
  await languages.init();
  catalogCards=await cardsLoaded;
  languageCards=new Map(normalizePayloadArray(catalogCards).map(c=>[c.id,c]));
  for(const card of languageCards.values())for(const image of card.card_images||[])languageArtCards.set(image.id,card);
  await languages.setCatalog(languageCards);
  imageQueue=new RenderQueue(getUserDataDir(),async id=>resolveDataFile('cards',id+'.jpg'),status=>{
    for(const win of BrowserWindow.getAllWindows())win.webContents.send('localized-image-ready',status);
  });
  imageQueue.setMode(mode);
  let preparationTimer;
  const english=async id=>{
    const file=resolveDataFile('cards',id+'.jpg');
    if(!file||imageQueue.selected!=='en')return null;
    return dataCache.englishFace(file,true);
  };
  prepareActive=(refresh=false)=>{
    const code=languages.state.active;
    imageQueue.select(code,refresh);
    clearTimeout(preparationTimer);
    preparationTimer=setTimeout(()=>{
      if(code!==languages.state.active||imageQueue.closed)return;
      const pack=code==='en'?{meta:{hash:'display-en-v2'},english}:languages.renderPack(code);
      if(pack.meta)imageQueue.schedule(code,pack,languageCards,dataCache.transfer).catch(console.warn);
    },500);
  };
  languages.onSelection=()=>prepareActive();
  dataCache.onCatalog=async cards=>{
    catalogCards={data:cards,updatedAt:new Date().toISOString()};
    languageCards=new Map(normalizePayloadArray(catalogCards).map(c=>[c.id,c]));
    languageArtCards.clear();
    for(const card of languageCards.values())for(const image of card.card_images||[])languageArtCards.set(image.id,card);
    await languages.setCatalog(languageCards);
    prepareActive(true);
  };
  prepareActive();
  const oldEmit=languages.emit;
  languages.emit=status=>{
    if(status.active!==imageQueue.selected)prepareActive();
    oldEmit(status);
  };
  setTimeout(()=>languages.resume(),3000);
  setTimeout(()=>cleanCache(getUserDataDir()).catch(console.warn),12000);
  registerLocalDataProtocol();
  createWindow();
  if (process.env.YGO_SELF_TEST === '1') require('./desktop/self-test')(mainWindow, startupStarted,dataCache.transfer);
  if (!process.env.YGO_TEST && !process.env.YGO_SELF_TEST) {
    mainWindow.webContents.once('did-finish-load',async()=>{
      const send=(event,value)=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send(event,value);};
      if(!customProfile)updater.check(app,getUserDataDir(),s=>send('app-update',s)).catch(e=>console.warn('Keeping installed release:',e.message));
      await dataCache.transfer;
      refreshCatalog(false).catch(console.warn);
    });
  }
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

ipcMain.handle('read-ygo-offline-data', async () => {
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
ipcMain.handle('update-ygo-offline-data', () => refreshCatalog(true));
async function refreshCatalog(manual){
  await dataCache.transfer;
  if(dataCache.central){
    if(!manual)return dataCache.status;
    const library=await require('./desktop/library.cjs').bootstrap(getUserDataDir(),s=>dataCache.emit(s),undefined,true);
    if(library){
      dataCache.lookup=library.ensure;
      dataCache.transfer=library.finish.finally(()=>{dataCache.lookup=null;});
      try{await dataCache.transfer;dataCache.emit({phase:'complete',coverReady:true,failures:0});}
      catch(e){dataCache.emit({phase:'partial',coverReady:true,failures:1});}
      finally{dataCache.transfer=null;}
    }
    if(languages.state.active!=='en')await languages.supplements.updateInstalled([languages.state.active]);
    prepareActive(true);
    if(!customProfile)await updater.check(app,getUserDataDir(),s=>mainWindow?.webContents.send('app-update',s));
    return dataCache.status;
  }
  const editions = require('./desktop/editions.cjs').refresh(getUserDataDir()).then(changed=>{
    if(changed && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('editions-changed');
  }).catch(console.warn);
  editions.then(()=>{
    const extra=require('./desktop/editions.cjs').client(getUserDataDir(),{});
    return require('./desktop/covers.cjs').sync(getUserDataDir(),extra.covers,()=>{
      if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send('cache-status',{...dataCache.status,coverReady:true});
    });
  }).catch(console.warn);
  const result = await dataCache.update(manual,!manual);
  if(manual)await editions;
  if(!manual&&!result.databaseChanged)return result;
  if(result.phase!=='offline')await languages.updateInstalled();
  prepareActive(true);
  if (result.phase === 'offline') throw new Error(result.message || 'Update incomplete; local data remains available.');
  return result;
}
ipcMain.handle('cache-status', () => dataCache?.status);
ipcMain.handle('product-images', async () => {
  const files = new Set();
  for(const root of [getSeedDataDir(),getUserDataDir()]) {
    for(const cover of await fsp.readdir(path.join(root,'covers')).catch(()=>[]))if(/^[a-f0-9]{20}\.webp$/.test(cover))files.add(cover);
    const names = await fsp.readdir(path.join(root,'products')).catch(()=>[]);
    for(const name of names) if(/\.(jpg|jpeg|png|webp)$/i.test(name)) files.add(name);
  }
  return [...files];
});
ipcMain.handle('read-session', async () => require('./desktop/cache').readJson(path.join(getUserDataDir(), 'session.json'), null));
ipcMain.handle('save-session', async (_event, state) => {
  const serialized = JSON.stringify(state);
  if (serialized.length > 100000000) throw new Error('Session is too large');
  sessionWrites = sessionWrites.catch(() => {}).then(() => atomicWrite(path.join(getUserDataDir(), 'session.json'), serialized));
  await sessionWrites;
});
ipcMain.handle('finish-close', async () => { await Promise.all([sessionWrites,modeChange.catch(()=>{})]); closing = true; mainWindow.close(); });

ipcMain.handle('support',()=>shell.openExternal('https://ko-fi.com/xhenryx'));
ipcMain.on('startup-options',event=>{
  event.returnValue={mode,language:startupLanguage(),media:fs.existsSync(mediaPath('icons')),back:fs.existsSync(mediaPath('back.webp')),marks:fs.existsSync(mediaPath('marks.png'))};
});
let modeChange=Promise.resolve();
ipcMain.handle('operation-mode',(_event,value)=>{
  if(!['speed','performance'].includes(value))throw Error('Invalid operating profile');
  modeChange=modeChange.catch(()=>{}).then(async()=>{
    await atomicWrite(path.join(profile,'mode'),value);
    imageQueue.setMode(value);
    mode=value;
    return mode;
  });
  return modeChange;
});
let libraryStatsJob;
ipcMain.handle('library-stats', async()=>{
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

ipcMain.handle('language-status',()=>({...languages.status(),images:Object.fromEntries(imageQueue.background)}));
ipcMain.handle('language-data',()=>{
 const data=languages.data();
 return data;
});
ipcMain.handle('language-activate',(_e,code)=>languages.activate(code));
ipcMain.handle('language-install',(_e,code)=>{languages.install(code).catch(()=>{});return true;});
ipcMain.handle('language-remove',(_e,code)=>languages.remove(code,imageQueue));
ipcMain.handle('language-cancel',(_e,code)=>languages.cancel(code));

// Only existing card assets are exposed, never an arbitrary renderer path.
ipcMain.handle('foil-atlas',async()=>{
 const file=mediaPath('marks.png');
 if((await fsp.stat(file)).size>8*1024*1024)throw Error('Oversized material atlas');
 return fsp.readFile(file);
});
ipcMain.handle('foil-source',async(_event,src)=>{
 const url=new URL(src);
 if(url.protocol==='ygo-data:'&&url.hostname==='cards'&&/^\/\d+\.jpg$/.test(url.pathname)){
  const file=resolveDataFile('cards',url.pathname.slice(1));
  if(file)return fsp.readFile(await dataCache.englishFace(file).catch(()=>file));
 }
 if(url.protocol==='file:'&&!url.host&&imageQueue){
  const file=require('node:url').fileURLToPath(url);
  const rel=path.relative(imageQueue.root,file).split(path.sep).join('/');
  if(/^(it|de|fr|pt)\/images\/\d+-\d+-[a-f0-9]{20}\.webp$/.test(rel))return fsp.readFile(file);
 }
 throw Error('Unsupported card image');
});
ipcMain.handle('localized-image',async(_e,{code,id,artId,repair})=>{
 if(code!==languages.state.active||!Number.isSafeInteger(Number(id)))return null;
 const card=languageCards.get(Number(id))||languageArtCards.get(Number(id));
 if(!card||!languages.packs.has(code))return null;
 languages.supplement(code,card);
 const translation=languages.translation(code,card);
 if(!translation)return null;
 const allowed=card.card_images?.map(i=>i.id)||[card.id];
 // Some callers hold a print's artwork ID instead of the canonical card ID.
 const art=allowed.includes(Number(artId))?Number(artId):allowed.includes(Number(id))?Number(id):allowed[0];
 if(!resolveDataFile('cards',art+'.jpg'))await dataCache.ensureImage('cards',art+'.jpg').catch(()=>null);
 if(code!==languages.state.active)return null;
 const file=await imageQueue.request(code,card,translation,true,art,repair===true);
 if(!file||code!==languages.state.active)return null;
 const ready=imageQueue.faces.get(code);
 if(ready)ready[card.id+'-'+art]=path.basename(file);
 return require('node:url').pathToFileURL(file).href;
});
app.on('will-quit',()=>{imageQueue?.close();updater.apply();});
