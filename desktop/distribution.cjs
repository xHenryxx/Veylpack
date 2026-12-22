'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const {atomicWrite,readJson}=require('./cache');
const origin='https://github.com/xHenryxx/Veylpack/releases/';
const base=origin+'latest/download/';
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const semver=/^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;
function compare(a,b){
 if(!semver.test(a)||!semver.test(b))throw Error('Stable version required');
 const v=b.split('.');
 return a.split('.').map((x,i)=>Number(x)-Number(v[i])).find(Boolean)||0;
}
function verify(data,sig,channel='release',key=require('node:fs').readFileSync(path.join(__dirname,'release.pub'))){
 if(!crypto.verify(null,data,key,Buffer.from(String(sig).trim(),'base64')))throw Error('Signature mismatch');
 const m=JSON.parse(data);
 if(m.schema!==1||m.application!=='Veylpack'||m.channel!==channel||!semver.test(m.version))throw Error('Unsupported manifest');
 return m;
}
function allowed(item){
 const {file,size,url,sha256}=item;
 if(!Number.isSafeInteger(size)||size<=0||size>512*1024*1024||!/^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid size or digest');
 const tag=url?.slice(origin.length).split('/')[1];
 if(tag?.startsWith('library-')){
  if(!semver.test(tag.slice(8))||url!==origin+'download/'+tag+'/'+file||
    !/^(?:library\.json\.gz|graphics\.zip|(?:card-images|product-images|faces-(?:en|it|fr|de|pt)|catalog|lang-(?:en|it|fr|de|pt))-\d+-[a-f0-9]{16}\.vpk)$/.test(file))throw Error('Untrusted library address');
  return;
 }
 if(!/^(?:Veylpack(?:_Setup)?\.exe|Veylpack_Source\.zip|packages\.json(?:\.sig)?|(?:catalog|assets|lang-(?:en|it|fr|de|pt))-\d+-[a-f0-9]{16}\.vpk)$/.test(file))throw Error('Unknown asset');
 const version=url?.slice(origin.length).split('/')[1]?.slice(1);
 if(!semver.test(version)||url!==origin+'download/v'+version+'/'+file)throw Error('Untrusted release address');
}
async function request(url,options={}){
 const r=await fetch(url,{signal:AbortSignal.timeout(120000),...options});
 const target=new URL(r.url);
 if(!r.ok||target.protocol!=='https:'||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(target.hostname))throw Error('Release unavailable '+r.status);
 return r;
}
async function small(url,limit,signal){
 const res=await request(url,{signal});
 let size=0;const chunks=[];
 for await(const b of res.body){
  if((size+=b.length)>limit)throw Error('Oversized manifest');
  chunks.push(b);
 }
 return Buffer.concat(chunks);
}
async function latest(signal=AbortSignal.timeout(15000)){
 const [raw,sig]=await Promise.all([small(base+'release.json',1024*1024,signal),small(base+'release.json.sig',200,signal)]);
 const m=verify(raw,sig);
 for(const item of m.files)allowed(item);
 return m;
}
async function digestFile(name,digest=crypto.createHash('sha256')){
 const stream=require('node:fs').createReadStream(name,{highWaterMark:512*1024});
 for await(const chunk of stream)digest.update(chunk);
 return digest;
}
async function download(dir,item,progress=()=>{},get=request){
 allowed(item);
 await fs.mkdir(dir,{recursive:true});
 const target=path.join(dir,item.file),temp=target+'.part';
 if(await fs.stat(target).then(s=>s.size===item.size).catch(()=>false)&&(await digestFile(target)).digest('hex')===item.sha256)return target;
 let offset=await fs.stat(temp).then(s=>s.size).catch(()=>0);
 if(offset>=item.size)offset=0;
 const r=await get(item.url,{headers:offset?{Range:'bytes='+offset+'-'}:{}});
 if(r.status===200)offset=0;
 else if(r.status!==206||r.headers.get('content-range')!=='bytes '+offset+'-'+(item.size-1)+'/'+item.size)throw Error('Bad resume response');
 // Hash the incoming bytes as we write them. On resume only the already
 // present prefix needs a disk read. Keep memory bounded across downloads.
 const digest=offset?await digestFile(temp):crypto.createHash('sha256');
 const file=await fs.open(temp,offset?'a':'w');
 try{
  for await(const bytes of r.body){
   offset+=bytes.length;
   if(offset>item.size)throw Error('Size exceeded');
   await file.writeFile(bytes);
   digest.update(bytes);
   progress(offset,item.size);
  }
  await file.sync();
 }finally{await file.close();}
 if(offset!==item.size)throw Error('Truncated download');
 if(digest.digest('hex')!==item.sha256||(await fs.stat(temp)).size!==item.size){
  await fs.unlink(temp);
  throw Error('Package integrity failed');
 }
 await fs.rename(temp,target);
 return target;
}
async function parallel(items,limit,fn){
 let cursor=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
  while(cursor<items.length)await fn(items[cursor++]);
 }));
}
function unpack(record,blob){
 const [id,offset,n,size,sha,compressed]=record;
 if(!Number.isSafeInteger(size)||size<1||size>64*1024*1024||offset<0||offset+n>blob.length)throw Error('Invalid record');
 let value=blob.subarray(offset,offset+n);
 if(compressed)value=z.inflateRawSync(value,{maxOutputLength:size});
 if(value.length!==size||hash(value)!==sha)throw Error('Corrupt record '+id);
 return value;
}
function validate(p,offline=false){
 if(!offline)allowed(p);
 if(!/^(?:catalog|assets|product-images|faces-(?:en|it|fr|de|pt)|card-images|lang-(?:en|it|fr|de|pt))$/.test(p.id)||!new RegExp('^'+p.id+'-\\d+-[a-f0-9]{16}\\.vpk$').test(p.file)||p.size>100*1024*1024)throw Error('Unexpected package');
 let n=0;const seen=new Set();
 for(const [name,offset,size] of p.records){
  if(seen.has(name)||offset!==n||!Number.isSafeInteger(size)||size<1||name.includes('..')||/[:\\]/.test(name))throw Error('Unsafe record');
  n+=size;seen.add(name);
 }
 if(n!==p.size)throw Error('Invalid package layout');
}
// Reconstruct a pack from its installed records and only changed byte ranges.
// The signature binds offsets, hashes and URL. Never combine unverified chunks.
async function delta(p,old,blob,get=request){
 validate(p);
 const available=new Map(old.records.map(r=>[r[0],r]));
 const target=Buffer.alloc(p.size),ranges=[];
 for(const r of p.records){
  const [id,offset,n,,sha]=r,previous=available.get(id);
  if(previous&&previous[4]===sha&&previous[2]===n){
   blob.copy(target,offset,previous[1],previous[1]+n);
  }else if(ranges.at(-1)?.end===offset)ranges.at(-1).end+=n;
  else ranges.push({start:offset,end:offset+n});
 }
 await parallel(ranges,3,async({start,end})=>{
  const r=await get(p.url,{headers:{Range:'bytes='+start+'-'+(end-1)}});
  if(r.status!==206||r.headers.get('content-range')!=='bytes '+start+'-'+(end-1)+'/'+p.size)throw Error('Unsupported server range');
  let at=start;
  for await(const b of r.body){
   if(at+b.length>end)throw Error('Range too large');
   target.set(b,at);at+=b.length;
  }
  if(at!==end)throw Error('Short range');
 });
 if(hash(target)!==p.sha256)throw Error('Delta integrity failed');
 return target;
}
function decodePublished(pack,blob,output){
 for(const r of pack.records){
  const id=r[0],value=unpack(r,blob);
  if(/^index\/[a-f0-9]{24}$/.test(id))output.sets.push(JSON.parse(value));
  else if(/^dict\/(en|it|fr|de|pt)\/(terms|ui)\/[a-f0-9]{24}$/.test(id)){
   const [,lang,kind]=id.split('/'),[k,v]=JSON.parse(value);
   (output.dictionaries[lang]??={ui:{},terms:{}})[kind][k]=v;
  }else if(/^media\/(?:card-glyphs\.json|marks\.png|(?:icons|attributes)\/[\w-]+\/[\p{L}\w -]+\.png)$/u.test(id)) output.media.set(id.slice(6),value);
  else throw Error('Unexpected public record');
 }
}
async function syncPublic(root,release){
 const dir=path.join(root,'published');
 const spec=release.files.find(f=>f.file==='packages.json');
 if(!spec)return false;
 const previous=await readJson(path.join(dir,'state.json'),{});
 if(previous.sha256===spec.sha256)return false;
 const [raw,sig]=await Promise.all(['packages.json','packages.json.sig'].map(async name=>fs.readFile(await download(dir,release.files.find(f=>f.file===name)))));
 if(hash(raw)!==spec.sha256)throw Error('Unpaired packages');
 const m=verify(raw,sig);
 if(m.version!==release.version||previous.version&&compare(m.version,previous.version)<0)throw Error('Stale packages');
 const dest=path.join(dir,spec.sha256),old=previous.packages||[];
 const output={sets:[],media:new Map(),dictionaries:{}};
 const installed=new Set();
 await fs.mkdir(dest,{recursive:true});
 // Solid packs are retained compressed as the baseline for future range updates.
 await parallel(m.packages,3,async p=>{
  validate(p);
  const former=old.find(x=>x.id===p.id);
  let blob;
  if(former){
   try{
    validate(former);
    const prev=await fs.readFile(path.join(dir,former.file));
    if(hash(prev)===former.sha256){
     blob=p.sha256===former.sha256?prev:await delta(p,former,prev);
     if(blob!==prev)await atomicWrite(path.join(dir,p.file),blob);
    }
   }catch{/* Retry using resumable full transfer for unavailable/invalid bases. */}
  }
  if(!blob)blob=await fs.readFile(await download(dir,p));
  decodePublished(p,blob,output);
  installed.add(p.id);
 });
 if(!installed.has('catalog')||!installed.has('assets')||m.packages.some(p=>p.depends.some(d=>!installed.has(d))))throw Error('Incomplete package set');
 await parallel([...output.media],6,([file,data])=>atomicWrite(path.join(dest,file),data));
 await atomicWrite(path.join(dest,'index.json'),JSON.stringify({hash:m.catalog,sets:output.sets,schema:4}));
 await atomicWrite(path.join(dest,'dictionaries.json'),JSON.stringify(output.dictionaries));
 await atomicWrite(path.join(dir,'state.json'),JSON.stringify({...m,sha256:spec.sha256}));
 for(const p of old){
  try{validate(p);}catch{continue}
  if(!m.packages.some(q=>q.file===p.file))await fs.unlink(path.join(dir,p.file)).catch(()=>{});
 }
 if(previous.sha256!==spec.sha256&&/^[a-f0-9]{64}$/.test(previous.sha256)){
  const previousDir=path.join(dir,previous.sha256);
  const prior=new Set();
  // This directory is owned exclusively by the signed release cache.
  for(const p of old)for(const [id] of p.records||[]){
   if(/^media\/(?:card-glyphs\.json|marks\.png|(?:icons|attributes)\/[\w-]+\/[\p{L}\w -]+\.png)$/u.test(id))prior.add(id.slice(6));
  }
  for(const file of [...prior,'dictionaries.json','index.json'])await fs.unlink(path.join(previousDir,file)).catch(()=>{});
 }
 return true;
}
module.exports={request,hash,verify,allowed,compare,latest,download,parallel,delta,unpack,validate,syncPublic,decodePublished};
