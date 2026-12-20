'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {hash,verify,validate,unpack,parallel}=require('./distribution.cjs');
const {atomicWrite,readJson}=require('./cache');
async function bootstrap(root,dir,notify=()=>{}){
 if(!dir||!path.isAbsolute(dir)||dir.startsWith('\\\\'))return;
 const mark=path.join(root,'offline-kit.json');
 const previous=await readJson(mark,{});
 if(previous.complete)return;
 // Seed only a new installation or resume our interrupted seed. Existing
 // collections, translations and source updates always take precedence.
 if(!previous.sha256&&await fs.stat(path.join(root,'cards.json')).catch(()=>null))return;
 const raw=await fs.readFile(path.join(dir,'offline.json'));
 const m=verify(raw,await fs.readFile(path.join(dir,'offline.json.sig')),'offline');
 const sha256=hash(raw);
 if(previous.sha256&&previous.sha256!==sha256)throw Error('Different transfer already in progress');
 const done=new Set(previous.done);
 const save=complete=>atomicWrite(mark,JSON.stringify({sha256,done:[...done],complete}));
 await save(false);
 const jobs=m.packages.filter(p=>!done.has(p.file));
 const read=async p=>{
  validate(p,true);
  const bytes=await fs.readFile(path.join(dir,p.file));
  if(bytes.length!==p.size||hash(bytes)!==p.sha256)throw Error('Offline integrity: '+p.file);
  return bytes;
 };
 for(const p of jobs.filter(p=>p.id==='catalog'||p.id.startsWith('lang-'))){
  const data=await read(p);
  const db={cards:[],products:[],sets:[]},localized={};
  let meta,manifest;
  for(const record of p.records){
   const value=JSON.parse(unpack(record,data));
   const [kind,group,id]=record[0].split('/');
   if(kind==='row'&&['cards','products','sets'].includes(group))db[group].push(value);
   else if(kind==='row'&&p.id==='lang-'+group&&/^\d+$/.test(id))localized[id]=value;
   else if(kind==='editions-meta.json')meta=value;
   else if(kind==='manifest.json')manifest=value;
  }
  if(p.id==='catalog'){
   if(!db.cards.length||!db.products.length||!meta||!manifest)throw Error('Incomplete catalog');
   await atomicWrite(path.join(root,'products.json'),JSON.stringify(db.products));
   await atomicWrite(path.join(root,'editions.json'),JSON.stringify({...meta,sets:db.sets}));
   await atomicWrite(path.join(root,'manifest.json'),JSON.stringify(manifest));
   await atomicWrite(path.join(root,'cards.json'),JSON.stringify({data:db.cards}));
  }else if(p.id!=='lang-en'){
   const folder=path.join(root,'languages',p.id.slice(5));
   if(!await fs.stat(path.join(folder,'manifest.json')).catch(()=>null)){
    const bytes=Buffer.from(JSON.stringify(localized)),digest=hash(bytes),cardsFile='cards-'+digest.slice(0,20)+'.json';
    await atomicWrite(path.join(folder,cardsFile),bytes);
    await atomicWrite(path.join(folder,'manifest.json'),JSON.stringify({cardsFile,hash:digest,bytes:bytes.length,records:Object.keys(localized).length}));
   }
  }
  done.add(p.file);await save(false);
 }
 const chunks=jobs.filter(p=>p.id.endsWith('-images'));
 const count=chunks.reduce((n,p)=>n+p.records.length,0);
 let completed=0;
 const finish=(async()=>{
  for(const p of chunks){
   const blob=await read(p);
   await parallel(p.records,8,async record=>{
    const file=record[0];
    if(!/^(?:cards\/\d+\.jpg|products\/[\w.-]+\.jpg|covers\/[a-f0-9]{20}\.webp)$/.test(file))throw Error('Invalid image key');
    const target=path.join(root,file);
    if(!await fs.stat(target).catch(()=>null))await atomicWrite(target,unpack(record,blob));
    if(++completed%100===0)notify({completed,total:count,coverReady:p.id==='product-images'});
   });
   done.add(p.file);await save(false);
   notify({completed,total:count,coverReady:p.id==='product-images'});
  }
  await save(true);
 })();
 finish.catch(()=>{}); // The application awaits this after displaying the core.
 return {finish,count};
}
module.exports={bootstrap};
