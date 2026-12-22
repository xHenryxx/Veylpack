const path = require('node:path');
const fs = require('node:fs');
const native = process.versions.electron ? require('original-fs') : fs;
const io = native.promises;
const { atomicWrite, readJson } = require('./cache');

function directDirectory(dir) {
  try {
    const stat = native.lstatSync(dir);
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch { return false; }
}

function chooseProfile(local) {
  const root = path.join(local, 'Veylpack');
  const profile = path.join(root, 'profile');
  const legacy = path.join(local, 'YGOPRODeck Drafter');
  native.mkdirSync(root, {recursive:true});
  if (!directDirectory(root)) throw Error('Invalid Veylpack data directory');
  if (directDirectory(legacy) && directDirectory(path.join(legacy,'ygo-data')) && !native.existsSync(profile)) {
    // Same volume, including Chromium Local Storage, IndexedDB and session files.
    // On failure keep the old tree intact and retry on the next launch.
    native.renameSync(legacy, profile);
  }
  native.mkdirSync(profile,{recursive:true});
  if (!directDirectory(profile)) throw Error('Invalid Veylpack profile');
  return profile;
}

function previousBuilds(profile) {
  const runtime = path.join(profile,'runtime');
  if (!directDirectory(runtime)) return [];
  const builds = [];
  for (const id of native.readdirSync(runtime)) {
    const dir = path.join(runtime,id);
    if (!/^[a-f0-9]{16}$/.test(id) || !directDirectory(dir)) continue;
    try {
      if (native.readFileSync(path.join(dir,'.ready'),'utf8').trim() !== id) continue;
      if (!['Veylpack.exe','YGOPRODeck Drafter.exe'].some(name=>native.existsSync(path.join(dir,name)))) continue;
      if (!directDirectory(path.join(dir,'resources'))) continue;
      const archive = path.join(dir,'resources','app.asar');
      const stat = native.lstatSync(archive);
      if (stat.isFile()) builds.push({dir,archive,time:stat.mtimeMs});
    } catch { /* Leave unknown and incomplete installations untouched. */ }
  }
  return builds.sort((a,b)=>b.time-a.time);
}

async function copyMissing(from,to,filter) {
  if (!fs.existsSync(from)) return;
  await io.mkdir(to,{recursive:true});
  if(!directDirectory(to))throw Error("Invalid migration target");
  const present = new Set(await io.readdir(to));
  for (const entry of await fs.promises.readdir(from,{withFileTypes:true})) {
    if (entry.isFile() && filter.test(entry.name) && !present.has(entry.name)) {
      await atomicWrite(path.join(to,entry.name),await fs.promises.readFile(path.join(from,entry.name)));
    }
  }
}

// Only app-owned, replaceable installation files are eligible. Unknown files
// (including a deck dropped next to a binary) veto removal of the entire build.
function generatedTree(dir,relative='') {
  for (const file of native.readdirSync(dir,{withFileTypes:true})) {
    const name=relative+file.name;
    if(file.isSymbolicLink())return false;
    if(file.isDirectory()){
      if(!/^(locales|resources|resources\/app\.asar\.unpacked(?:\/node_modules(?:\/.*)?)?)$/.test(name))return false;
      if(!generatedTree(path.join(dir,file.name),name+'/'))return false;
    }else if(!/^(?:\.ready|(?:Veylpack|YGOPRODeck Drafter)(?:_wer\.dll|\.exe)|chrome_(?:100|200)_percent\.pak|locales\/[\w-]+\.pak|(?:d3dcompiler_47|dxcompiler|dxil|ffmpeg|libEGL|libGLESv2|vk_swiftshader|vulkan-1)\.dll|icudtl\.dat|LICENSE\.electron\.txt|LICENSES\.chromium\.html|resources\.pak|(?:snapshot_blob|v8_context_snapshot)\.bin|vk_swiftshader_icd\.json|resources\/(?:app\.asar|elevate\.exe|app\.asar\.unpacked\/node_modules\/.+\.(?:dll|node|json|js|cjs|md|txt)|app\.asar\.unpacked\/node_modules\/.+\/LICENSE))$/i.test(name))return false;
  }
  return true;
}

async function importLegacy(profile,builds) {
  if (!builds.length || !process.versions.electron) return;
  const root=path.join(profile,'ygo-data');
  if(!directDirectory(root))throw Error('Invalid legacy data root');
  const {archive}=builds[0];
  const old=path.join(archive,'frontend','build');
  const source=path.join(archive,'desktop');
  const data=path.join(old,'data');
  if (!fs.existsSync(path.join(data,'cards.json'))) throw Error('Unreadable legacy catalog');
  await copyMissing(data,root,/^(cards|products|supplemental-cards)\.json$/);
  await copyMissing(source,root,/^editions\.json$/);
  await copyMissing(path.join(source,'covers'),path.join(root,'covers'),/^[a-f0-9]{20}\.webp$/);
  await copyMissing(path.join(data,'products'),path.join(root,'products'),/^[^\\/]+\.jpg$/i);
  await copyMissing(path.join(data,'cards'),path.join(root,'cards'),/^\d+\.(jpg|png)$/);
  // Catalog refreshes replace cards.json. Preserve older IDs and imported
  // pre-errata records in a small separate library with local entries first.
  const cards=await readJson(path.join(root,'cards.json'),null);
  const oldCards=await readJson(path.join(data,'cards.json'),null);
  if(!oldCards?.data?.length)throw Error('Missing source catalog');
  const {mergeCards,readSupplement}=require('./supplemental.cjs');
  const extra=mergeCards(readSupplement(root),readSupplement(data),
    oldCards.data.filter(c=>c.legacyOnly),(cards?.data||[]).filter(c=>c.legacyOnly));
  const additional=path.join(root,'supplemental-cards.json');
  if(extra.length){
    const previous=await readJson(additional,null);
    if(native.existsSync(additional)&&!Array.isArray(previous?.data))throw Error('Unexpected supplemental format');
    await atomicWrite(additional,JSON.stringify({...previous,data:extra}));
  }
  const products=await readJson(path.join(root,'products.json'),null);
  if(!cards?.data?.length || !(products?.data || products)?.length)throw Error('Legacy catalog validation failed');
  const migrated=new Set(await io.readdir(path.join(root,'cards')));
  for(const name of await fs.promises.readdir(path.join(data,'cards'))){
    if(/^\d+\.(jpg|png)$/.test(name)&&!migrated.has(name))throw Error('Incomplete artwork migration');
  }
  await atomicWrite(path.join(profile,'imported-runtime.json'),JSON.stringify({name:path.basename(builds[0].dir)}));
}

// Electron retains open handles on the ASAR it reads. Reap only on the next
// successful launch, so an interrupted copy can be resumed byte-for-byte.
async function maintain(profile) {
  const builds=previousBuilds(profile);
  if (!builds.length) return;
  const imported=await readJson(path.join(profile,'imported-runtime.json'),{});
  if(imported.name!==path.basename(builds[0].dir))return importLegacy(profile,builds);
  for (const {dir} of builds) {
    if (path.dirname(dir)!==path.join(profile,'runtime') || !generatedTree(dir))continue;
    await io.rm(dir,{recursive:true,force:true,maxRetries:2}).catch(console.warn);
  }
  await io.rmdir(path.join(profile,'runtime')).catch(()=>{});
}

async function pruneFaces(dir,index) {
  const images=path.join(dir,'images');
  if(!directDirectory(dir)||!directDirectory(images))return 0;
  let removed=0;
  const verified=new Set();
  const ready=new Set(Object.values(index));
  const names=new Set(await io.readdir(images));
  for(const name of names){
    const match=/^(\d+-\d+)-[a-f0-9]{20}\.webp$/.exec(name);
    if(!match||ready.has(name))continue;
    const current=index[match[1]];
    if(!current||!names.has(current)||!current.startsWith(match[1]+'-')||!/^\d+-\d+-[a-f0-9]{20}\.webp$/.test(current))continue;
    if(!verified.has(current)){
    const file=path.join(images,current);
    const stat=await io.lstat(file).catch(()=>null);
    if(!stat?.isFile()||stat.size<500)continue;
    const handle=await io.open(file,'r');
    const header=Buffer.alloc(12);
    try{await handle.read(header,0,12,0);}finally{await handle.close();}
    if(header.toString('ascii',0,4)!=='RIFF'||header.toString('ascii',8)!=='WEBP'||header.readUInt32LE(4)+8!==stat.size)continue;
    verified.add(current);
    }
    await io.unlink(path.join(images,name));removed++;
  }
  return removed;
}

async function deduplicateProducts(root){
 const products=await readJson(path.join(root,'products.json'),[]);
 const dir=path.join(root,'products');
 if(!directDirectory(dir))return;
 const entries=await io.readdir(dir);
 const byName=new Set(entries),stable=new Set();
 const rows=products.data||products;
 if(!Array.isArray(rows))return;
 for(const p of rows)stable.add(p.set_code+'.jpg');
 for(const p of rows){
  const legacy=p.local_image_file,code=p.set_code+'.jpg';
  if(!legacy||!byName.has(legacy)||!byName.has(code)||stable.has(legacy)||!/\.jpg$/i.test(legacy))continue;
  const old=path.join(dir,legacy),next=path.join(dir,code);
  const a=await io.lstat(old),b=await io.lstat(next);
  if(!a.isFile()||!b.isFile()||a.size!==b.size||a.size<100)continue;
  if((await io.readFile(old)).equals(await io.readFile(next))){
    await io.unlink(old);byName.delete(legacy);
  }
 }
}
// Remove only obsolete machine-generated display copies with a replacement
// in the verified store. Keep source images, user files and unported prints.
async function retireGenerated(root,prints) {
 if(!prints?.ready('en')||!directDirectory(root))return;
 const english=path.join(root,'display-en-v2');
 if(directDirectory(english)){
  for(const name of await io.readdir(english)){
   const match=/^(\d+)\.jpg-\d+-\d+\.jpg$/.exec(name);
   if(match&&prints.lookup.has('prints/en/'+match[1]+'.print'))await io.unlink(path.join(english,name)).catch(()=>{});
  }
 }
 if(!directDirectory(path.join(root,'languages')))return;
 for(const code of ['it','fr','de','pt']){
  if(!prints.ready(code))continue;
  const dir=path.join(root,'languages',code),images=path.join(dir,'images');
  if(!directDirectory(dir)||!directDirectory(images))continue;
  const index=await readJson(path.join(dir,'faces.json'),{});
  for(const [key,name] of Object.entries(index.ready||{})){
   const match=/^(\d+)-(\d+)-[a-f0-9]{20}\.webp$/.exec(name);
   if(!match||key!==match[1]+'-'+match[2]||!prints.lookup.has('prints/'+code+'/'+match[2]+'.print'))continue;
   await io.unlink(path.join(images,name)).catch(()=>{});
  }
 }
}
async function cleanCache(root) {
  await deduplicateProducts(root);
  for(const dir of [root, ...['cards','products','covers','display-en-v2'].map(n=>path.join(root,n))]){
    if(!directDirectory(dir))continue;
    const entries=await io.readdir(dir);
    for(const name of entries){
      if(!/\.[\da-f-]{36}\.tmp$/.test(name))continue;
      const file=path.join(dir,name);
      // An atomic catalog write may have renamed the temporary file
      // between readdir and lstat. Continue cleaning the remaining entries.
      try{
        if(Date.now()-(await io.lstat(file)).mtimeMs>86400000)await io.unlink(file);
      }catch(error){if(error.code!=='ENOENT')throw error;}
    }
    if(path.basename(dir)!=='display-en-v2')continue;
    // Keep the prepared English set. Retire only superseded display copies
    // after a replacement for the same source has actually landed.
    const names=new Set(entries);
    for(const name of entries){
      const match=/^(\d+\.jpg)-\d+-\d+\.jpg$/.exec(name);
      if(!match)continue;
      const stat=await io.stat(path.join(root,'cards',match[1])).catch(()=>null);
      if(!stat)continue;
      const current=match[1]+'-'+stat.size+'-'+Math.floor(stat.mtimeMs)+'.jpg';
      if(name!==current&&names.has(current))await io.unlink(path.join(dir,name));
    }
  }
}
module.exports={chooseProfile,previousBuilds,importLegacy,maintain,pruneFaces,cleanCache,retireGenerated,generatedTree};
