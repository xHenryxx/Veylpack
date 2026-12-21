'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),z=require('node:zlib');
const {allowed,compare,download,hash,parallel,delta,request,unpack,validate,verify}=require('./distribution.cjs');
const {atomicWrite,readJson}=require('./cache');
const index=require('./content.json');
const metadata=['catalog','lang-en','lang-it','lang-fr','lang-de','lang-pt'];
const isPicture=p=>['card-images','product-images'].includes(p.id);
const imageName=/^(?:cards\/\d+\.jpg|products\/[\w.-]+\.jpg|covers\/[a-f0-9]{20}\.webp)$/;
const slot=p=>p.file.slice(0,p.file.lastIndexOf('-'));
const exists=file=>fs.access(file).then(()=>true,()=>false);
function checkManifest(raw,pin=index){
 const m=verify(raw,pin.signature,'library');
 if(m.version!==pin.version)throw Error('Incorrect library version');
 const keys=new Set(),ids=new Set(),files=new Set();
 const accepted=new Map(pin.files.map(f=>[f.file,f]));
 for(const p of [m.graphics,...m.packages]){
  allowed(p);
  const a=accepted.get(p.file);
  if(!a||p.sha256!==a.sha256||p.url!==a.url||p.size!==a.size)throw Error('Unpinned archive');
  accepted.delete(p.file);
  if(p===m.graphics)continue;
  validate(p);
  if(keys.has(slot(p))||(!isPicture(p)&&(!metadata.includes(p.id)||ids.has(p.id))))throw Error('Unexpected package');
  keys.add(slot(p));ids.add(p.id);
  if(isPicture(p))for(const [name] of p.records){
   if(!imageName.test(name)||files.has(name))throw Error('Invalid image key');
   files.add(name);
  }
 }
 if(accepted.size||[...metadata,'product-images','card-images'].some(k=>!ids.has(k))||
    m.packages.some(p=>p.depends.some(k=>!ids.has(k))))throw Error('Incomplete library');
 return m;
}
async function seedBytes(p){
 if(!process.versions.electron)return;
 const name=p.file==='library.json.gz'?p.file:p.id+'.vpk';
 const base=require('electron').app.isPackaged?process.resourcesPath:path.join(__dirname,'..','build-cache');
 const bytes=await fs.readFile(path.join(base,'starter',name)).catch(()=>null);
 if(bytes?.length===p.size&&hash(bytes)===p.sha256)return bytes;
}
async function loadIndex(dir,pin,online){
 const folder=path.join(dir,pin.manifest.sha256);
 if(!/^[a-f0-9]{64}$/.test(pin.manifest.sha256)||pin.manifest.file!=='library.json.gz')throw Error('Unexpected library');
 const seed=online&&await seedBytes(pin.manifest);
 const zip=seed||await fs.readFile(online?await download(folder,pin.manifest):path.join(folder,'library.json.gz'));
 if(hash(zip)!==pin.manifest.sha256)throw Error('Corrupt library index');
 const result=checkManifest(z.gunzipSync(zip,{maxOutputLength:32*1024*1024}),pin);
 if(seed&&!await exists(path.join(folder,pin.manifest.file)))await atomicWrite(path.join(folder,pin.manifest.file),seed);
 return result;
}
async function records(dir,p,former){
 const file=path.join(dir,p.file);
 let bytes=await fs.readFile(file).catch(()=>null);
 if(bytes&&hash(bytes)===p.sha256)return bytes;
 const seed=await seedBytes(p);
 if(seed)return seed;
 if(former){
  validate(former);
  const previous=await fs.readFile(path.join(dir,former.file)).catch(()=>null);
  if(previous&&hash(previous)===former.sha256){
   // A bad range never displaces a good installed database.
   bytes=await delta(p,former,previous);
   await atomicWrite(file,bytes);
   return bytes;
  }
 }
 return fs.readFile(await download(dir,p));
}
function decode(p,blob){
 const rows={},products=[],sets=[],cards=[];
 let provider,edition;
 for(const r of p.records){
  const key=r[0],value=JSON.parse(unpack(r,blob));
  if(p.id==='catalog'){
   if(key==='manifest.json')provider=value;
   else if(key==='editions-meta.json')edition=value;
   else if(key.startsWith('row/sets/'))sets.push(value);
   else if(key.startsWith('row/products/'))products.push(value);
   else throw Error('Invalid product');
  }else if(p.id==='lang-en'&&key==='row/cards/'+value.id)cards.push(value);
  else if(p.id!=='lang-en'&&key.startsWith('row/'+p.id.slice(5)+'/')&&/^\d+$/.test(key.split('/')[2]))rows[key.split('/')[2]]=value;
  else throw Error('Wrong language');
 }
 if(p.id==='catalog'){
  if(!provider||!edition||!products.length||!sets.length)throw Error('Missing product data');
  return {provider,products,editions:{...edition,sets}};
 }
 if(p.id==='lang-en'&&cards.length)return {data:cards};
 if(!Object.keys(rows).length)throw Error('No translations');
 return rows;
}
async function installCore(root,dir,m,old){
 const get=async id=>{
  const p=m.packages.find(p=>p.id===id);
  return decode(p,await records(dir,p,old?.packages.find(o=>o.id===id)));
 };
 const [base,cards]=await Promise.all([get('catalog'),get('lang-en')]);
 const current=await readJson(path.join(root,'manifest.json'),{});
 const newer=(current.version?.[0]?.last_update||'')>(base.provider.version?.[0]?.last_update||'');
 const ed=await readJson(path.join(root,'editions.json'),{});
 if(!newer||!await exists(path.join(root,'cards.json'))){
  await atomicWrite(path.join(root,'products.json'),JSON.stringify(base.products));
  await atomicWrite(path.join(root,'cards.json'),JSON.stringify(cards));
  await atomicWrite(path.join(root,'manifest.json'),JSON.stringify({...current,...base.provider}));
 }
 if(!ed.sets?.length||ed.schema!==4||(!newer&&ed.hash!==base.editions.hash)){
  await atomicWrite(path.join(root,'editions.json'),JSON.stringify({...ed,...base.editions}));
  await atomicWrite(path.join(root,'edition-revisions.json'),JSON.stringify({checked:Date.now()}));
 }
}
async function installLanguage(root,dir,p,former){
 const folder=path.join(root,'languages',p.id.slice(5));
 const marker=path.join(folder,'manifest.json');
 const previous=await readJson(marker,{});
 // An explicit removal stays in effect across launches.
 if(former&&!previous.cardsFile&&!await exists(marker))return;
 if(previous.pack===p.sha256&&await exists(path.join(folder,previous.cardsFile)))return;
 const rows=decode(p,await records(dir,p,former));
 const bytes=Buffer.from(JSON.stringify(rows)),digest=hash(bytes),cardsFile='cards-'+digest.slice(0,20)+'.json';
 await atomicWrite(path.join(folder,cardsFile),bytes);
 await atomicWrite(marker,JSON.stringify({cardsFile,hash:digest,bytes:bytes.length,records:Object.keys(rows).length,pack:p.sha256}));
 if(/^cards-[a-f0-9]{20}\.json$/.test(previous.cardsFile)&&previous.cardsFile!==cardsFile)
  await fs.unlink(path.join(folder,previous.cardsFile)).catch(()=>{});
}
// Image records are stored without recompression. Read only missing byte ranges,
// even when a later insertion shifted every offset in a shard.
async function readRange(p,first,last,get=request){
 const start=first[1],end=last[1]+last[2];
 const r=await get(p.url,{headers:{Range:'bytes='+start+'-'+(end-1)}});
 if(r.status!==206||r.headers.get('content-range')!=='bytes '+start+'-'+(end-1)+'/'+p.size)throw Error('Wrong image range');
 let offset=0;
 const bytes=Buffer.alloc(end-start);
 for await(const part of r.body){
  if(offset+part.length>bytes.length)throw Error('Excess bytes');
  bytes.set(part,offset);offset+=part.length;
 }
 if(offset!==bytes.length)throw Error('Short image range');
 return bytes;
}
function pictureQueue(root,dir,parts,notify,done,checkpoint,images={}){
 const lookup=new Map(),busy=new Map(),pending=new Map();
 let completed=0,failures=0;
 for(const p of parts)for(const r of p.records)lookup.set(r[0],[p,r]);
 const total=lookup.size;
 const remember=(r,stat)=>{
  if(!r[0].startsWith('covers/'))images[r[0]]={sha256:r[4],size:stat.size,mtimeMs:stat.mtimeMs};
 };
 const progress=(coverReady=false)=>notify({phase:'installing',completed,total,coverReady});
 async function save(r,bytes,start=0){
  const [name,offset,size,,digest]=r;
  const data=bytes.subarray(offset-start,offset-start+size);
  if(data.length!==size||hash(data)!==digest)throw Error('Corrupt picture '+name);
  const file=path.join(root,name);
  await atomicWrite(file,data);
  remember(r,await fs.stat(file));
 }
 async function ensure(name){
  const found=lookup.get(name);
  if(!found)return;
  const [p,r]=found,target=path.join(root,name);
  if(await exists(target))return target;
  if(busy.has(p.file)){
   await busy.get(p.file).catch(()=>{});
   if(await exists(target))return target;
  }
  if(!pending.has(name))pending.set(name,readRange(p,r,r).then(b=>save(r,b,r[1])).then(()=>target).finally(()=>pending.delete(name)));
  return pending.get(name);
 }
 async function install(p,first){
  const missing=[];
  if(first)missing.push(...p.records);
  else await parallel(p.records,8,async r=>{
   if(pending.has(r[0]))await pending.get(r[0]).catch(()=>{});
   const file=path.join(root,r[0]);
   const stat=await fs.stat(file).catch(()=>null);
   const known=images[r[0]];
   if(stat?.size===r[2]&&known?.sha256===r[4]&&known.mtimeMs===stat.mtimeMs)return;
   if(stat?.size!==r[2]||hash(await fs.readFile(file))!==r[4])missing.push(r);
   else remember(r,stat);
  });
  const temp=path.join(dir,p.file);
  const included=p.file.startsWith('product-images-0-')&&await seedBytes(p);
  if(included){
   await parallel(missing,8,r=>save(r,included));
  }else if(missing.length===p.records.length||await exists(temp)||await exists(temp+'.part')){
   const bytes=await fs.readFile(await download(dir,p));
   await parallel(missing,8,r=>save(r,bytes));
   await fs.unlink(temp).catch(()=>{});
  }else{
   const ranges=[];
   for(const r of missing.sort((a,b)=>a[1]-b[1])){
    const last=ranges.at(-1)?.at(-1);
    if(last&&last[1]+last[2]===r[1])ranges.at(-1).push(r);
    else ranges.push([r]);
   }
   for(const block of ranges){
    const data=await readRange(p,block[0],block.at(-1));
    await parallel(block,6,r=>save(r,data,block[0][1]));
   }
  }
  done.add(p.sha256);
  await checkpoint();
 }
 async function finish(){
  const present=new Set();
  for(const name of ['products','cards','covers']){
   const list=await fs.readdir(path.join(root,name)).catch(()=>[]);
   for(const file of list)present.add(name+'/'+file);
  }
  progress();
  await parallel(parts,3,async p=>{
   if(!done.has(p.sha256)||p.records.some(([name])=>!present.has(name))){
    done.delete(p.sha256);
    const task=install(p,!p.records.some(([name])=>present.has(name)||pending.has(name)));
    busy.set(p.file,task);
    try{await task;}catch(error){failures++;console.warn(p.file,error.message);}
    finally{busy.delete(p.file);}
   }
   if(done.has(p.sha256))completed+=p.records.length;
   progress(p.id==='product-images');
  });
  if(failures)throw Error('Incomplete image transfer');
 }
 return {ensure,finish};
}
async function restoreLanguage(root,code){
 if(!['it','fr','pt','de'].includes(code))throw Error('Unsupported language');
 const dir=path.join(root,'library');
 const m=await loadIndex(dir,index,true);
 const p=m.packages.find(p=>p.id==='lang-'+code);
 await installLanguage(root,dir,p);
}
async function bootstrap(root,notify=()=>{},pin=index,repair=false){
 const dir=path.join(root,'library'),state=path.join(dir,'state.json');
 const previous=await readJson(state,{});
 const same=previous.pin?.manifest?.sha256===pin.manifest.sha256;
 if(previous.pin&&compare(pin.version,previous.pin.version)<0)return;
 if(!repair&&same&&previous.complete&&await exists(path.join(root,'cards.json'))&&await exists(path.join(root,'editions.json'))&&await exists(path.join(root,'products.json')))return;
 const m=await loadIndex(dir,pin,true);
 const old=same?m:previous.pin&&await loadIndex(dir,previous.pin,false).catch(()=>null);
 if(!same||!await exists(path.join(root,'cards.json'))||!await exists(path.join(root,'editions.json'))||!await exists(path.join(root,'products.json')))await installCore(root,dir,m,old);
 const failures=[];
 await parallel(m.packages.filter(p=>/^lang-(it|de|pt|fr)$/.test(p.id)),3,async p=>{
  try{await installLanguage(root,dir,p,previous.failures?.includes(p.id)?null:old?.packages.find(o=>o.id===p.id));}
  catch(e){failures.push(p.id);console.warn(p.id,e.message);}
 });
 const parts=m.packages.filter(isPicture).sort((a,b)=>Number(a.id==='card-images')-Number(b.id==='card-images'));
 const done=new Set(repair?[]:parts.map(p=>p.sha256).filter(h=>previous.done?.includes(h)));
 let writes=Promise.resolve();
 const save=(complete=false)=>writes=writes.catch(()=>{}).then(()=>atomicWrite(state,JSON.stringify({pin,done:[...done],complete,failures})));
 await save();
 const manifestFile=path.join(root,'manifest.json');
 const manifest=await readJson(manifestFile,{});
 const starter=parts.filter(p=>p.file.startsWith('product-images-0-'));
 manifest.images||={};
 if(starter.length)await pictureQueue(root,dir,starter,notify,done,save,manifest.images).finish()
   .catch(error=>console.warn('Retrying TCG covers',error.message));
 const queue=pictureQueue(root,dir,parts,notify,done,save,manifest.images);
 const finish=queue.finish().then(async()=>{
  await atomicWrite(manifestFile,JSON.stringify(manifest));
  if(failures.length)throw Error('Missing languages');
  await save(true);
  for(const p of old?.packages||[])if(!isPicture(p)&&!m.packages.some(q=>q.file===p.file))await fs.unlink(path.join(dir,p.file)).catch(()=>{});
 });
 finish.catch(()=>{});
 return {ensure:queue.ensure,finish};
}
module.exports={bootstrap,restoreLanguage,checkManifest,decode,readRange,pictureQueue};
