const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
const manifest=require('./manifest.json');const {SupplementStore}=require('./supplements.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function read(p,fallback=null){try{return JSON.parse(await fs.readFile(p,'utf8'));}catch{return fallback;}}
async function write(p,data){await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p+'.tmp',JSON.stringify(data));await fs.rename(p+'.tmp',p);}
class LanguageStore{
 constructor(root,emit=()=>{},fetcher=fetch){this.root=path.join(root,'languages');this.emit=emit;this.fetch=fetcher;this.jobs=new Map();this.packs=new Map();this.state={active:'en',jobs:{}};this.supplements=new SupplementStore(root,fetcher);this.merged=new Map();}
 async init(){this.state=await read(path.join(this.root,'state.json'),this.state);for(const l of manifest.languages.filter(l=>!l.bundled)){
 if(this.prints&&!this.prints.ready(l.code))continue;const dir=path.join(this.root,l.code),meta=await read(path.join(dir,'manifest.json'));if(!meta||this.prints&&!this.prints.dictionaryReady(l.code,meta))continue;try{const bytes=await fs.readFile(path.join(dir,meta.cardsFile||'cards.json'));if(hash(bytes)!==meta.hash)continue;if(this.prints)this.prints.present.add(this.prints.dictionaries.get(l.code).file);this.packs.set(l.code,{meta,cards:JSON.parse(bytes)});}catch{}}
 if(this.prints){
  // Completed shards remain reusable after cancellation or an unclean exit.
  this.state.jobs=Object.fromEntries(manifest.languages.filter(l=>!l.bundled&&!this.packs.has(l.code)&&this.state.jobs[l.code]).map(l=>[l.code,{phase:'cancelled'}]));
  if(!manifest.languages.some(l=>l.code===this.state.requested))delete this.state.requested;
  if(this.state.active!=='en'&&!this.packs.has(this.state.active)&&manifest.languages.some(l=>l.code===this.state.active))this.state.requested??=this.state.active;
 }
 if(!this.packs.has(this.state.active))this.state.active='en';return this.status();}

 async setCatalog(cards){this.catalog=cards;if(this.prints)return;for(const [code,pack] of this.packs){await this.supplements.init(code,cards);this.audit(code,pack);}this.merged.clear();}
 primary(pack,card){if(!pack)return;return pack.cards[card.id]||(card.historicalAlias?undefined:card.card_images?.map(i=>pack.cards[i.id]).find(Boolean));}
 renderPack(code){return {...this.packs.get(code),translation:card=>this.translation(code,card)};}
 audit(code,pack){if(!this.catalog)return;const missing=[],unchangedEffect=[],englishPendulum=[];const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();const pend=c=>c.pend_desc||c.desc?.match(/\[\s*Pendulum Effect\s*\]\s*([\s\S]*?)\[\s*Monster Effect\s*\]/i)?.[1];for(const card of this.catalog.values()){const translation=this.primary(pack,card);if(!translation?.name||!translation?.desc){missing.push(card.id);continue;}if(normalize(card.desc)===normalize(translation.desc))unchangedEffect.push(card.id);if(pend(card)&&normalize(pend(card))===normalize(pend(translation)))englishPendulum.push(card.id);}pack.audit={catalog:this.catalog.size,matched:this.catalog.size-missing.length,coverage:(this.catalog.size-missing.length)/this.catalog.size,unchangedEffect:unchangedEffect.length,englishPendulum:englishPendulum.length};write(path.join(this.root,code,'coverage.json'),{...pack.audit,sourceHash:pack.meta.sourceHash,missing,unchangedEffect,englishPendulum}).catch(()=>{});}
 status(){return {...manifest,compiled:Boolean(this.prints),active:this.state.active,requested:this.state.requested??null,downloading:[...this.jobs.keys()].find(k=>['downloading','verifying'].includes(this.state.jobs[k]?.phase))??null,languages:manifest.languages.map(l=>({...l,...this.packs.get(l.code)?.audit,bytes:this.prints?.bytes(l.code)??l.bytes,installed:this.prints?this.prints.ready(l.code)&&(l.bundled||this.packs.has(l.code)):l.bundled||this.packs.has(l.code),local:this.packs.has(l.code)?{...this.packs.get(l.code).meta,supplementRevision:this.supplements.revision}:undefined,job:this.state.jobs[l.code]}))};}
 async save(){const snapshot=JSON.parse(JSON.stringify(this.state));this.saving=(this.saving||Promise.resolve()).catch(()=>{}).then(()=>write(path.join(this.root,'state.json'),snapshot));await this.saving;this.emit(this.status());}
 async activate(code){if(code!=='en'&&!this.packs.has(code))throw Error('Language pack is not installed.');if(this.state.active!==code)this.merged.clear();this.state.active=code;delete this.state.requested;this.onSelection?.(code);await this.save();return this.data();}
 data(){const code=this.state.active,pack=this.packs.get(code);if(!pack)return {code,cards:{}};const key=code+':'+pack.meta.hash+':'+this.supplements.revision;if(!this.merged.has(key)){const cards={...pack.cards};for(const card of this.catalog?.values()||[]){const translated=this.translation(code,card);if(translated){cards[card.id]=translated;if(!card.historicalAlias)for(const image of card.card_images||[])if(!this.catalog.has(image.id)||image.id===card.id)cards[image.id]=translated;}}this.merged.clear();this.merged.set(key,cards);}return {code,cards:this.merged.get(key)};}
 translation(code,card){const primary=this.primary(this.packs.get(code),card);return this.supplements.get(code,card,primary)||primary;}
 supplement(code,card){if(!this.packs.has(code))return;const revision=this.supplements.revision;this.supplements.request(code,card,this.primary(this.packs.get(code),card)).then(result=>{if(result&&this.supplements.revision!==revision){this.merged.clear();this.emit(this.status());}}).catch(()=>{});}
 async resume(){
  if(this.prints){
   const wanted=new Set(['en',this.state.requested,...this.prints.state.languages]);
   for(const code of wanted){
    if(!code)continue;
    if(!this.prints.ready(code)||code!=='en'&&!this.packs.has(code)){
     await this.install(code,{refresh:true});
    }else if(this.state.requested===code){
     // The last shard was committed but the previous session closed before
     // saving the selection. No network request is needed to finish it.
     await this.activate(code);
    }
   }
   return;
  }
  const code=this.state.requested;if(code&&['downloading','verifying','queued','error'].includes(this.state.jobs[code]?.phase))this.install(code).catch(()=>{});}
 async remove(code,queue){
  if(!manifest.languages.some(l=>l.code===code&&!l.bundled)||!this.packs.has(code)||this.jobs.has(code))throw Error('Unavailable language');
  const dir=path.resolve(this.root,code);
  if(path.dirname(dir)!==path.resolve(this.root))throw Error('Invalid pack path');
  this.packs.delete(code);delete this.state.jobs[code];this.merged.clear();
  if(this.state.active===code)this.state.active='en';
  await this.save();
  await queue?.stopLanguage(code);
  await this.prints?.remove(code);
  const prefix=code+':';
  await Promise.allSettled([...this.supplements.pending].filter(([key])=>key.startsWith(prefix)).map(([,task])=>task));
  for(const collection of [this.supplements.entries,this.supplements.attempted])for(const key of collection.keys())if(key.startsWith(prefix))collection.delete(key);
  await fs.rm(dir,{recursive:true,force:true,maxRetries:3});this.emit(this.status());
 }
 async cancel(code){if(this.state.requested===code)delete this.state.requested;this.jobs.get(code)?.abort();this.state.jobs[code]={phase:'cancelled'};await this.save();}
 async install(code,{refresh=false}={}){const language=manifest.languages.find(l=>l.code===code&&(!l.bundled||this.prints));if(!language)throw Error('Unsupported language.');if(this.jobs.has(code))return;if(this.packs.has(code)&&!refresh)return this.activate(code);
 if(!refresh)this.state.requested=code;
 const controller=new AbortController();this.jobs.set(code,controller);const previous=this.packs.get(code),dir=path.join(this.root,code);await fs.mkdir(dir,{recursive:true});const partial=path.join(dir,'download.part');let received=0;
 try{
 if(this.prints||(!refresh&&this.restore)){
  if(this.prints){
   this.state.jobs[code]={phase:'downloading',received:0,total:this.prints.bytes(code)};
   await this.save();
   await this.prints.install(code,job=>{
    if(controller.signal.aborted)return;
    received=job.received;
    this.state.jobs[code]=job;
    this.emit(this.status());
   },controller.signal);
   controller.signal.throwIfAborted();
   if(code==='en'){
    this.state.jobs[code]={phase:'complete'};
    if(this.state.requested===code)delete this.state.requested;
    return await this.save();
   }
  }else await this.restore(code);
  const meta=await read(path.join(dir,'manifest.json'));
  const bytes=await fs.readFile(path.join(dir,meta.cardsFile));
  if(hash(bytes)!==meta.hash)throw Error('Incorrect local language');
  controller.signal.throwIfAborted();
  const pack={meta,cards:JSON.parse(bytes)};
  this.packs.set(code,pack);if(!this.prints)this.audit(code,pack);this.state.jobs[code]={phase:'complete'};
  if(this.state.requested===code)return await this.activate(code);
  return await this.save();
 }
 try{received=(await fs.stat(partial)).size;}catch{}this.state.jobs[code]={phase:'downloading',received,total:null};await this.save();
 const headers={'Accept-Encoding':'identity'};if(received){headers.Range=`bytes=${received}-`;const resume=await read(path.join(dir,'download.json'));if(resume?.etag)headers['If-Range']=resume.etag;}else if(refresh&&previous?.meta.etag)headers['If-None-Match']=previous.meta.etag;
 const response=await this.fetch(language.endpoint,{headers,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(180000)])});if(response.status===304){this.state.jobs[code]={phase:'complete'};await this.save();return;}
 if(!response.ok)throw Error(`Download failed (${response.status}).`);if(response.status!==206)received=0;else if(!response.headers.get('content-range')?.startsWith(`bytes ${received}-`))throw Error('Invalid download resume range.');await write(path.join(dir,'download.json'),{etag:response.headers.get('etag')});
 const total=response.headers.get('content-encoding')&&!['identity'].includes(response.headers.get('content-encoding'))?null:Number(response.headers.get('content-length'))||null;const handle=await fs.open(partial,received?'a':'w');let last=0;
 try{for await(const chunk of response.body){await handle.write(chunk);received+=chunk.length;if(Date.now()-last>150){last=Date.now();this.state.jobs[code]={phase:'downloading',received,total:response.status===206?(Number(response.headers.get('content-range')?.split('/')[1])||null):total};this.emit(this.status());}}}finally{await handle.close();}
 this.state.jobs[code]={phase:'verifying',received,total:received};await this.save();const bytes=await fs.readFile(partial);const parsed=JSON.parse(bytes);if(!Array.isArray(parsed.data)||parsed.data.length<100)throw Error('Invalid language catalog.');const cards={};for(const c of parsed.data){if(!Number.isSafeInteger(c.id)||c.id<=0||typeof c.name!=='string'||typeof c.desc!=='string')throw Error('Invalid card identifiers or text.');if(cards[c.id])throw Error('Duplicate card identifier.');cards[c.id]={name:c.name,desc:c.desc,pend_desc:c.pend_desc,monster_desc:c.monster_desc};}
 const encoded=Buffer.from(JSON.stringify(cards));const meta={cardsFile:'cards-'+hash(encoded).slice(0,20)+'.json',hash:hash(encoded),sourceHash:hash(bytes),bytes:encoded.length,downloadBytes:received,records:Object.keys(cards).length,etag:response.headers.get('etag'),updatedAt:new Date().toISOString()};await write(path.join(dir,meta.cardsFile),cards);await write(path.join(dir,'manifest.json'),meta);await fs.unlink(partial);await fs.unlink(path.join(dir,'download.json')).catch(()=>{});if(previous?.meta.cardsFile&&previous.meta.cardsFile!==meta.cardsFile)await fs.unlink(path.join(dir,previous.meta.cardsFile)).catch(()=>{});this.packs.set(code,{cards,meta});this.audit(code,this.packs.get(code));this.state.jobs[code]={phase:'complete'};if(!refresh&&this.state.requested===code)return await this.activate(code);await this.save();return this.data();
 }catch(error){if(controller.signal.aborted)this.state.jobs[code]={phase:'cancelled'};else this.state.jobs[code]={phase:'error',message:error.message,received};await this.save();throw error;}finally{this.jobs.delete(code);}}
 async updateInstalled(){const code=this.state.active;if(code==='en')return;await this.supplements.updateInstalled([code]);this.merged.clear();if(code===this.state.active)await this.install(code,{refresh:true}).catch(()=>{});}
}
module.exports={LanguageStore,manifest,hash};
