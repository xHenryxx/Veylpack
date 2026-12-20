const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalize=value=>String(value||'').normalize('NFKC').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim().toLowerCase();
const pend=c=>c?.pend_desc||c?.desc?.match(/\[\s*Pendulum Effect\s*\]\s*([\s\S]*?)\[\s*Monster Effect\s*\]/i)?.[1];
function needsSupplement(card,translation){return !translation?.desc||Boolean(pend(card)&&normalize(pend(card))===normalize(pend(translation)));}
function verifiedTranslation(card,primary,payload,code){
 const id=card.misc_info?.[0]?.konami_id,en=payload.cardData?.en,local=payload.cardData?.[code];
 if(!Number.isSafeInteger(id)||card.historicalAlias||en?.id!==id||local?.id!==id||normalize(en.name)!==normalize(card.name)||typeof local.effectText!=='string'||!local.name)return null;
 if(card.type?.includes('Monster')&&(['atk','def'].some(k=>card[k]!=null&&en[k]!=null&&Number(card[k])!==Number(en[k]))))return null;
 if(primary?.name&&normalize(primary.name)!==normalize(local.name))return null;
 const isPendulum=card.type?.includes('Pendulum');if(isPendulum&&!local.pendulumEffectText)return null;
 return {name:local.name,desc:isPendulum?`[Pendulum Effect]\n${local.pendulumEffectText}\n[Monster Effect]\n${local.effectText}`:local.effectText,...(isPendulum?{pend_desc:local.pendulumEffectText,monster_desc:local.effectText}:{}),source:'YGOResources',sourceId:id};
}
class SupplementStore{
 constructor(root,fetcher=fetch){this.root=path.join(root,'languages');this.fetch=fetcher;this.entries=new Map();this.pending=new Map();this.attempted=new Set();this.tail=Promise.resolve();this.revision=0;}
 async init(code,cards){const dir=path.join(this.root,code,'supplements');const entries=await fs.readdir(dir).catch(()=>[]);for(const file of entries){if(!/^\d+\.json$/.test(file))continue;try{const record=JSON.parse(await fs.readFile(path.join(dir,file),'utf8'));const card=cards.get(Number(file.slice(0,-5)));if(card&&record.id===card.id&&record.sourceId===card.misc_info?.[0]?.konami_id&&record.hash===digest(record.translation)&&!card.historicalAlias)this.entries.set(`${code}:${card.id}`,record);}catch{}}}
 get(code,card,primary){const entry=this.entries.get(`${code}:${card.id}`);return entry?.primaryHash===digest(primary||null)?entry.translation:null;}
 async updateInstalled(codes){
  const records=[...this.entries].filter(([key])=>codes.includes(key.split(':')[0]));if(!records.length)return;
  try{const revision=Math.min(...records.map(([,r])=>r.cacheRevision||0));const response=await this.fetch(`https://db.ygoresources.com/manifest/${revision}`,{signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return;const changed=await response.json(),next=Number(response.headers.get('x-cache-revision'))||revision;
   for(const [key,record] of records){const code=key.split(':')[0],file=path.join(this.root,code,'supplements',record.id+'.json');const branch=changed?.data?.card;const invalid=changed===1||changed?.data===1||branch===1||Boolean(branch?.[record.sourceId])||Boolean(changed?.[`/data/card/${record.sourceId}`]);if(invalid){this.entries.delete(key);this.attempted.delete(key);await fs.unlink(file).catch(()=>{});this.revision++;}else if(next!==record.cacheRevision){record.cacheRevision=next;await fs.writeFile(file+'.tmp',JSON.stringify(record));await fs.rename(file+'.tmp',file);}}
  }catch{/* Offline: keep verified cached translations. */}
 }
 request(code,card,primary){const key=`${code}:${card.id}`;if(this.get(code,card,primary))return Promise.resolve(this.get(code,card,primary));if(this.pending.has(key))return this.pending.get(key);if(this.attempted.has(key)||!needsSupplement(card,primary)||!Number.isSafeInteger(card.misc_info?.[0]?.konami_id)||card.historicalAlias)return Promise.resolve(null);
 this.attempted.add(key);const task=this.tail.catch(()=>{}).then(async()=>{try{const id=card.misc_info[0].konami_id;const response=await this.fetch(`https://db.ygoresources.com/data/card/${id}`,{signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return null;const translated=verifiedTranslation(card,primary,await response.json(),code);if(!translated)return null;const record={id:card.id,sourceId:id,primaryHash:digest(primary||null),translation:translated,hash:digest(translated),cacheRevision:Number(response.headers.get('x-cache-revision'))||0};const file=path.join(this.root,code,'supplements',card.id+'.json');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file+'.tmp',JSON.stringify(record));await fs.rename(file+'.tmp',file);this.entries.set(key,record);this.revision++;return translated;}catch{return null;}finally{await new Promise(r=>setTimeout(r,700));}}).finally(()=>this.pending.delete(key));this.pending.set(key,task);this.tail=task;return task;
 }
}
module.exports={SupplementStore,needsSupplement,verifiedTranslation};
