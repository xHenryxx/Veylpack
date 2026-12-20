const faceVersion=process.env.VEYLPACK_MEDIA&&require('node:fs').existsSync(require('node:path').join(process.env.VEYLPACK_MEDIA,'card-glyphs.json'))?'original-face-4':'portable-face-1';
const {Worker}=require('node:worker_threads');
const path=require('node:path');const fs=require('node:fs/promises');const {hash}=require('./store.cjs');
class RenderQueue{
 constructor(root,source,emit=()=>{}){this.root=path.join(root,'languages');this.source=source;this.emit=emit;this.queue=[];this.pending=new Map();this.requests=new Map();this.workers=new Set();this.idle=[];this.active=0;
 this.limit=Math.max(1,Math.min(4,Math.floor(require('node:os').availableParallelism()/3)));
 this.completed=0;this.closed=false;this.background=new Map();this.faces=new Map();}
 setMode(mode){
  this.limit=Math.max(1,Math.min(mode==='speed'?2:4,Math.floor(require('node:os').availableParallelism()/3)));
  while(this.workers.size>this.limit && this.idle.length){
   const worker=this.idle.pop();
   this.workers.delete(worker);worker.terminate();
  }
 }
 request(code,card,translation,priority=false,artId=card.card_images?.[0]?.id||card.id,repair=false){
  const key=JSON.stringify([code,card.id,artId,translation]);
  if(this.requests.has(key)){if(priority){const index=this.queue.findIndex(j=>j.key===key);if(index>=0)this.queue.unshift(...this.queue.splice(index,1));}return this.requests.get(key);}
  const promise=this.prepare(key,code,card,translation,priority,artId,repair).catch(()=>null).finally(()=>this.requests.delete(key));this.requests.set(key,promise);return promise;
 }
 async prepare(key,code,card,translation,priority,artId,repair){if(this.closed)return null;const source=await this.source(artId);if(!source)return null;const original=await fs.stat(source);const version=hash(JSON.stringify([card.id,artId,translation,original.size,original.mtimeMs,'renderer-4',faceVersion])).slice(0,20);const target=path.join(this.root,code,'images',`${card.id}-${artId}-${version}.webp`);if(!repair)try{const stat=await fs.stat(target);if(stat.size>500){const file=await fs.open(target,'r');try{const head=Buffer.alloc(12);await file.read(head,0,12,0);if(head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP'&&head.readUInt32LE(4)+8===stat.size)return target;}finally{await file.close();}}}catch{}
  return new Promise(done=>{const job={key,id:target,artId,card,translation,source,target,language:code,done};priority?this.queue.unshift(job):this.queue.push(job);this.tick();});
 }
 // One lazy producer per pack: never enqueue thousands of promises/filesystem calls.
 async stopLanguage(code){
  this.background.delete(code);this.faces.delete(code);
  const jobs=this.queue.filter(j=>j.language===code);
  this.queue=this.queue.filter(j=>j.language!==code);
  jobs.forEach(j=>j.done(null));
  await Promise.allSettled([...this.requests].filter(([key])=>JSON.parse(key)[0]===code).map(([,p])=>p));
 }
 async schedule(code,pack,cards){
  const version=hash(JSON.stringify([faceVersion,pack.meta.hash,[...cards.keys()]]));
  if(this.background.get(code)?.version===version)return;
  const state={version,completed:0,total:0,failed:0};this.background.set(code,state);
  const valid=()=>!this.closed&&this.background.get(code)===state;
  const file=path.join(this.root,code,'faces.json');
  const index=await fs.readFile(file,'utf8').then(JSON.parse).catch(()=>null);
  const present=new Set(await fs.readdir(path.join(this.root,code,'images')).catch(()=>[]));
  const ready={},signatures={},jobs=[];
  const checkpoint=()=>require('../cache').atomicWrite(file,JSON.stringify({version,ready,signatures}));
  for(const card of cards.values()){
   if(!pack.cards[card.id])continue;
   const signature=hash(JSON.stringify([faceVersion,card.type,card.attribute,card.typeline,card.race,pack.cards[card.id]])).slice(0,20);
   signatures[card.id]=signature;
   for(const art of card.card_images?.length?card.card_images:[card]){
    state.total++;const key=card.id+'-'+art.id;
    if(index?.signatures?.[card.id]===signature||(!index?.signatures&&index?.version===version))ready[key]=index?.ready?.[key];
    if(ready[key]&&present.has(ready[key])&&ready[key].startsWith(key+'-')&&/^[0-9]+-[0-9]+-[a-f0-9]{20}\.webp$/.test(ready[key]))state.completed++;else {delete ready[key];jobs.push({card,art,key});}
   }
  }
  if(!valid())return;
  this.faces.set(code,ready);
  if(this.lazy){this.background.delete(code);return;}
  if(!jobs.length){
   if(!index?.signatures||index.version!==version)await checkpoint();
   if(valid())await require('../profile.cjs').pruneFaces(path.dirname(file),ready);
   return;
  }
  const report=()=>this.emit({code,phase:'images',...state});
  report();
  let cursor=0,write=Promise.resolve();
  const consume=async()=>{
   while(valid()&&cursor<jobs.length){
    const {card,art,key}=jobs[cursor++];
    const result=await this.request(code,card,pack.translation?.(card)||pack.cards[card.id],false,art.id);
    if(!valid())return;
    if(result)ready[key]=path.basename(result);else state.failed++;
    state.completed++;
    if(state.completed%10===0||state.completed===state.total)report();
    if(state.completed%200===0||state.completed===state.total){
     write=write.then(()=>valid()&&checkpoint()).catch(console.warn);
    }
   }
  };
  await Promise.all(Array.from({length:Math.min(this.limit,jobs.length)},consume));
  await write;
  if(valid()&&state.failed)this.background.delete(code);
  if(valid()&&!state.failed){
   await checkpoint();
   await require('../profile.cjs').pruneFaces(path.dirname(file),ready);
  }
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
   this.emit({code:job.language,id:job.card.id,artId:job.artId,completed:this.completed,remaining:this.queue.length,addedBytes:bytes});
   this.tick();
  };
  const onMessage=message=>{if(message.id===job.id)finish(message.error?null:job.target,message.bytes||0);};
  const onError=()=>finish(null,0,true);
  try{
   await fs.mkdir(path.dirname(job.target),{recursive:true});
   if(this.closed)return finish(null);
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
