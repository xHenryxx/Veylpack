'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const {hash,download,parallel,delta,request}=require('./distribution.cjs');
const {atomicWrite,readJson}=require('./cache');
const {readPrint}=require('./print.cjs');

const slot=p=>p.file.slice(0,p.file.lastIndexOf('-'));
const codes=['en','it','fr','de','pt'];
const stat=file=>fs.stat(file).catch(()=>null);
const MiB=1024**2;
async function readRecord(file,r){
 const handle=await fs.open(file,'r');
 try{
  const bytes=Buffer.allocUnsafe(r[2]);
  const {bytesRead}=await handle.read(bytes,0,r[2],r[1]);
  if(bytesRead!==r[2]||hash(bytes)!==r[4])throw Error('Damaged print '+r[0]);
  return bytes;
 }finally{await handle.close();}
}
class PrintStore{
 constructor(dir,m,old,readRange,metadata,get=request){
  this.dir=dir;
  this.m=m;
  this.readRange=readRange;
  this.metadata=metadata;
  this.get=get;
  this.marker=path.join(dir,'prints.json');
  this.cache=new Map();
  this.used=0;
  this.limit=Math.max(16,Math.min(64,Math.floor(os.totalmem()/2**29)*2))*MiB;
  this.parallelism=Math.max(2,Math.min(os.availableParallelism(),os.totalmem()>=8*2**30?5:3));
  this.pending=new Map();
  this.present=new Set();
  this.old=new Map(old?.packages.map(p=>[slot(p),p]));
  this.lookup=new Map();
  this.parts=m.packages.filter(p=>p.id.startsWith('faces-'));
  this.groups=new Map(codes.map(code=>[code,this.parts.filter(p=>p.id==='faces-'+code)]));
  this.dictionaries=new Map(m.packages.filter(p=>p.id.startsWith('lang-')).map(p=>[p.id.slice(5),p]));
  this.partial=new Map();
  for(const p of this.parts)for(const r of p.records)this.lookup.set(r[0],{p,r});
 }
 async init(){
  const saved=await readJson(this.marker,null);
  this.state={
   languages:Array.isArray(saved?.languages)?saved.languages.filter(k=>codes.includes(k)):[],
   files:saved?.files&&typeof saved.files==='object'&&!Array.isArray(saved.files)?saved.files:{}
  };
  await parallel(this.parts,8,async p=>{
   const info=await stat(path.join(this.dir,p.file));
   if(info?.size===p.size&&this.state.files[p.sha256]===info.mtimeMs)this.present.add(p.file);
   else{
    const part=await stat(path.join(this.dir,p.file+'.part'));
    if(part?.size>0&&part.size<p.size)this.partial.set(p.file,part.size);
   }
  });
  return this;
 }
 save(){
  this.saving=(this.saving||Promise.resolve()).catch(()=>{}).then(()=>atomicWrite(this.marker,JSON.stringify(this.state)));
  return this.saving;
 }
 forCode(code){return this.groups.get(code)||[];}
 ready(code){return this.state.languages.includes(code)&&this.forCode(code).length>0&&this.forCode(code).every(p=>this.present.has(p.file));}
 dictionaryReady(code,meta){return meta?.pack===this.dictionaries.get(code)?.sha256;}
 bytes(code){
  const dict=this.dictionaries.get(code);
  const extra=code!=='en'&&dict&&!this.present.has(dict.file)?dict.size:0;
  return this.forCode(code).reduce((n,p)=>this.present.has(p.file)?n:n+p.size-(this.partial.get(p.file)||0),extra);
 }
 async fetchPart(p,update,signal){
  if(this.present.has(p.file))return;
  const file=path.join(this.dir,p.file),former=this.old.get(slot(p));
  const get=(url,options)=>this.get(url,{...options,signal:AbortSignal.any([signal,AbortSignal.timeout(240000)])});
  if(former&&former.sha256!==p.sha256){
   const previous=await fs.readFile(path.join(this.dir,former.file)).catch(()=>null);
   if(previous&&hash(previous)===former.sha256){
    const changed=await delta(p,former,previous,get);
    await atomicWrite(file,changed);
    return;
   }
  }
  await download(this.dir,p,update,get);
 }
 async install(code,notify=()=>{},signal=new AbortController().signal){
  if(!codes.includes(code))throw Error('Unsupported language');
  const parts=this.forCode(code);
  if(!parts.length)throw Error('Missing language');
  const total=this.bytes(code),offsets=new Map(),initial=new Map(this.partial);
  let received=0,last=0;
  const progress=(p,offset)=>{
   offset=Math.max(0,offset-(initial.get(p.file)||0));
   received+=offset-(offsets.get(p.file)||0);
   offsets.set(p.file,offset);
   if(Date.now()-last>=160||received===total){
    last=Date.now();
    notify({phase:'downloading',received,total});
   }
  };
  const dict=this.dictionaries.get(code);
  if(code!=='en'){
   await this.metadata(code,signal);
   if(dict&&!this.present.has(dict.file)){
    this.present.add(dict.file);
    progress(dict,dict.size);
   }
  }
  const failures=[];
  await parallel(parts.filter(p=>!this.present.has(p.file)),this.parallelism,async p=>{
   for(let n=0;n<4&&!signal.aborted;n++){
    try{
     await this.fetchPart(p,value=>progress(p,value),signal);
     this.state.files[p.sha256]=(await fs.stat(path.join(this.dir,p.file))).mtimeMs;
     this.partial.delete(p.file);
     this.present.add(p.file);
     progress(p,p.size);
     await this.save();
     return;
    }catch(error){
     const part=await stat(path.join(this.dir,p.file+'.part'));
     this.partial.set(p.file,part?.size<p.size?part.size:0);
     if(n===3){failures.push(error);return;}
     await delay(500*2**n,null,{signal}).catch(()=>{});
    }
   }
  });
  signal.throwIfAborted();
  if(failures.length)throw failures[0];
  if(!this.state.languages.includes(code))this.state.languages.push(code);
  await this.save();
  for(const part of parts){
   const prev=this.old.get(slot(part));
   if(prev&&prev.file!==part.file){
    delete this.state.files[prev.sha256];
    await fs.unlink(path.join(this.dir,prev.file)).catch(()=>{});
   }
  }
 }
 async remove(code){
  if(!codes.includes(code)||code==='en')throw Error('Invalid language');
  this.state.languages=this.state.languages.filter(k=>k!==code);
  for(const p of this.m.packages.filter(p=>p.id==='faces-'+code||p.id==='lang-'+code)){
   this.present.delete(p.file);this.partial.delete(p.file);
   delete this.state.files[p.sha256];
   for(const suffix of ['','.part'])await fs.unlink(path.join(this.dir,p.file+suffix)).catch(()=>{});
  }
  this.cache.clear();this.used=0;
  await this.save();
 }
 record(key){
  const found=this.lookup.get(key);
  if(!found)return null;
  if(this.pending.has(key))return this.pending.get(key);
  if(this.cache.has(key)){
   const value=this.cache.get(key);
   this.cache.delete(key);this.cache.set(key,value);
   return value;
  }
  const task=this.load(found).then(bytes=>{
   this.cache.set(key,bytes);this.used+=bytes.length;
   while(this.used>this.limit){
    const [old,data]=this.cache.entries().next().value;
    this.used-=data.length;this.cache.delete(old);
   }
   return bytes;
  }).finally(()=>this.pending.delete(key));
  this.pending.set(key,task);
  return task;
 }
 async load({p,r}){
  const file=path.join(this.dir,p.file);
  if(this.present.has(p.file)){
   try{return await readRecord(file,r);}
   catch{
    this.present.delete(p.file);
    delete this.state.files[p.sha256];
    await this.save();
   }
  }
  // An on-screen print can be fetched before its archive finishes downloading.
  const bytes=await this.readRange(p,r,r,this.get);
  if(hash(bytes)!==r[4])throw Error('Damaged range');
  return bytes;
 }
 async read(id,code,material=false){
  if(!/^\d+$/.test(id))return null;
  const suffix='/'+id+'.print';
  const [base,face]=await Promise.all([this.record('prints/en'+suffix),
   code!=='en'&&this.ready(code)?this.record('prints/'+code+suffix):null]);
  return base?readPrint(base,face,material):null;
 }
}
module.exports={PrintStore,readRecord};
