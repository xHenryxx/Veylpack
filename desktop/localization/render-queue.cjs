const faceVersion='original-'+require('../content.json').files.find(f=>f.file==='graphics.zip').sha256;
const {setImmediate:yieldToUI,setTimeout:pause}=require('node:timers/promises');
const {Worker}=require('node:worker_threads');
const path=require('node:path');const fs=require('node:fs/promises');const {hash}=require('./store.cjs');
class RenderQueue{
 constructor(root,source,emit=()=>{}){this.root=path.join(root,'languages');this.source=source;this.emit=emit;this.queue=[];this.pending=new Map();this.requests=new Map();this.workers=new Set();this.idle=[];this.active=0;
 this.limit=Math.max(1,Math.min(4,Math.floor(require('node:os').availableParallelism()/3)));
 this.epoch=0;this.urgent=new Set();this.writes=Promise.resolve();this.completed=0;this.closed=false;this.background=new Map();this.faces=new Map();}
 setMode(mode){
  this.limit=Math.max(1,Math.min(mode==='speed'?2:4,Math.floor(require('node:os').availableParallelism()/3)));
  while(this.workers.size>this.limit && this.idle.length){
   const worker=this.idle.pop();
   this.workers.delete(worker);worker.terminate();
  }
 }
 // A change of selection also invalidates requests still waiting on disk I/O.
 select(code,refresh=false){
  if(this.selected===code&&!refresh)return;
  this.selected=code;
  this.epoch++;
  this.background.clear();
  this.faces.clear();
  this.urgent.clear();
  for(const job of this.queue.splice(0))job.done(null);
 }
 request(code,card,translation,priority=false,artId=card.card_images?.[0]?.id||card.id,repair=false){
  if(this.closed||this.selected&&this.selected!==code)return Promise.resolve(null);
  const epoch=this.epoch;
  const key=JSON.stringify([code,card.id,artId,translation,epoch]);
  if(priority){
   this.urgent.add(key);
   const index=this.queue.findIndex(j=>j.key===key);
   if(index>=0)this.queue.unshift(...this.queue.splice(index,1));
  }
  if(this.requests.has(key))return this.requests.get(key);
  const promise=this.prepare(key,code,card,translation,artId,repair,epoch)
   .catch(()=>null).then(file=>this.epoch===epoch?file:null)
   .finally(()=>{this.requests.delete(key);this.urgent.delete(key);});
  this.requests.set(key,promise);
  return promise;
 }
 async prepare(key,code,card,translation,artId,repair,epoch){
  const source=await this.source(artId);
  if(!source||epoch!==this.epoch)return null;
  const original=await fs.stat(source);
  const version=hash(JSON.stringify([card.id,artId,translation,original.size,original.mtimeMs,'renderer-4',faceVersion])).slice(0,20);
  const target=path.join(this.root,code,'images',card.id+'-'+artId+'-'+version+'.webp');
  if(!repair)try{
   const stat=await fs.stat(target);
   if(stat.size>500){
    const file=await fs.open(target,'r');
    try{
     const head=Buffer.alloc(12);await file.read(head,0,12,0);
     if(head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP'&&head.readUInt32LE(4)+8===stat.size)return target;
    }finally{await file.close();}
   }
  }catch{}
  if(this.closed||epoch!==this.epoch)return null;
  return new Promise(done=>{
   const job={key,id:target,artId,card,translation,source,target,language:code,done,epoch};
   this.urgent.has(key)?this.queue.unshift(job):this.queue.push(job);
   this.tick();
  });
 }
 async stopLanguage(code){
  if(this.selected===code)this.select('en');
  this.background.delete(code);this.faces.delete(code);
  const jobs=this.queue.filter(j=>j.language===code);
  this.queue=this.queue.filter(j=>j.language!==code);
  jobs.forEach(j=>j.done(null));
  await this.writes;
  await Promise.allSettled([...this.requests].filter(([key])=>JSON.parse(key)[0]===code).map(([,p])=>p));
 }
 async schedule(code,pack,cards,transfer){
  if(this.closed)return;
  this.select(code);
  const english=code==='en';
  const version=hash(JSON.stringify([faceVersion,pack.meta.hash,[...cards.keys()]]));
  if(this.background.get(code)?.version===version)return;
  const state={version,completed:0,total:0,failed:0};
  this.background.set(code,state);
  const valid=()=>!this.closed&&this.background.get(code)===state;
  const report=()=>{if(valid())this.emit({code,phase:'images',...state});};
  // A checkpoint is only a shortcut. Surviving files are also recognized by
  // their content-derived names after an interruption or an immediate switch.
  const file=path.join(this.root,code,'faces.json');
  await this.writes;
  const index=english?null:await fs.readFile(file,'utf8').then(JSON.parse).catch(()=>null);
  const present=new Set(english?[]:await fs.readdir(path.join(this.root,code,'images')).catch(()=>[]));
  const ready={},signatures={},jobs=[];
  let scanned=0;
  for(const card of cards.values()){
   if(++scanned%64===0)await yieldToUI();
   if(!valid())return;
   const translation=english?null:pack.translation?.(card)||pack.cards[card.id];
   if(!english&&!translation)continue;
   if(!english)signatures[card.id]=hash(JSON.stringify([faceVersion,card.type,card.attribute,card.typeline,card.race,translation])).slice(0,20);
   for(const art of card.card_images?.length?card.card_images:[card]){
    state.total++;
    const key=card.id+'-'+art.id;
    const name=index?.ready?.[key];
    if(name&&index.signatures?.[card.id]===signatures[card.id]&&present.has(name)&&name.startsWith(key+'-')&&/^[0-9]+-[0-9]+-[a-f0-9]{20}\.webp$/.test(name)){
     ready[key]=name;state.completed++;
    }else jobs.push({card,art,key,translation});
   }
  }
  if(!valid())return;
  if(!english)this.faces.set(code,ready);
  const checkpoint=()=>{
   if(!english)this.writes=this.writes.then(()=>valid()&&require('../cache').atomicWrite(file,JSON.stringify({version,ready,signatures}))).catch(console.warn);
   return this.writes;
  };
  report();
  // One background producer leaves the other worker slots to visible cards.
  // Never start per-card HTTP downloads here. The signed image transfer already
  // fetches the shared artwork, including the files missing on the first pass.
  const deferred=[];
  async function processBatch(batch,waitForArtwork,queue){
   for(const job of batch){
    while(valid()&&queue.urgent.size)await pause(24);
    if(!valid())return;
    if(scanned++%128===0){
     const space=await fs.statfs(path.dirname(queue.root)).catch(()=>null);
     if(!valid())return;
     if(space&&space.bavail*space.bsize<1024**3){queue.background.delete(code);queue.emit({code,phase:'images',...state,paused:true});return;}
    }
    const {card,art,key,translation}=job;
    const result=english ? await pack.english(art.id).catch(()=>null) :
       await queue.request(code,card,translation,false,art.id);
    if(!valid())return;
    if(!result&&waitForArtwork){deferred.push(job);continue;}
    if(!result)state.failed++;
    else if(!english)ready[key]=path.basename(result);
    state.completed++;
    if(state.completed%20===0)report();
    if(state.completed%400===0)await checkpoint();
    await yieldToUI();
   }
  }
  await processBatch(jobs,transfer,this);
  if(valid()&&deferred.length){
   await transfer.catch(()=>{});
   await processBatch(deferred,false,this);
  }
  if(!valid())return;
  report();
  if(!english&&(jobs.length||index?.version!==version))await checkpoint();
  if(valid()&&state.failed)this.background.delete(code);
  if(valid()&&!english&&!state.failed&&jobs.length)await require('../profile.cjs').pruneFaces(path.dirname(file),ready);
 }
 async tick(){
  if(this.closed||this.active>=this.limit||!this.queue.length)return;
  this.active++;
  const job=this.queue.shift();
  let worker,timer,settled=false;
  const finish=(result,bytes=0,discard=false)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);
   if(worker){
    worker.off('message',onMessage);worker.off('error',onError);worker.off('exit',onError);
    if(discard||this.closed||this.workers.size>this.limit){this.workers.delete(worker);worker.terminate();}
    else {
     this.idle.push(worker);
     clearTimeout(worker.retire);
     worker.retire=setTimeout(()=>{
      const i=this.idle.indexOf(worker);
      if(i<0)return;
      this.idle.splice(i,1);this.workers.delete(worker);worker.terminate();
     },30000);
     worker.retire.unref();
    }
   }
   this.active--;job.done(result);this.completed++;
   if(this.urgent.has(job.key))this.emit({code:job.language,id:job.card.id,artId:job.artId,completed:this.completed,remaining:this.queue.length,addedBytes:bytes});
   this.tick();
  };
  const onMessage=message=>{if(message.id===job.id)finish(message.error?null:job.target,message.bytes||0);};
  const onError=()=>finish(null,0,true);
  try{
   await fs.mkdir(path.dirname(job.target),{recursive:true});
   if(this.closed||job.epoch!==this.epoch)return finish(null);
   worker=this.idle.pop()||new Worker(path.join(__dirname,'render-worker.cjs'));
   this.workers.add(worker);
   worker.on('message',onMessage);worker.once('error',onError);worker.once('exit',onError);
   timer=setTimeout(onError,30000);
   const {done,key,...payload}=job;
   worker.postMessage(payload);
  }catch{onError();}
 }
 close(){
  this.closed=true;
  for(const job of this.queue)job.done(null);
  this.queue=[];
  for(const worker of this.workers)worker.terminate();
  this.workers.clear();this.idle=[];
 }
}
module.exports={RenderQueue};
