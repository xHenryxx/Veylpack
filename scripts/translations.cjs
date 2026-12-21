// Join by print identifiers. Names are used for disambiguation, never as the only key.
'use strict';
const normalize=s=>String(s||'').normalize('NFKC').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim().toLowerCase();
function indexCards(bytes){
 const {unzipSync}=require('fflate');
 const payload=unzipSync(bytes,{filter:f=>f.name==='cards.json'&&f.originalSize<260000000});
 const byId=new Map(),byKonami=new Map();
 function index(map,id,c){
  if(Number.isSafeInteger(id)&&id>0)map.set(id,map.has(id)&&map.get(id)!==c?null:c);
 }
 for(const c of JSON.parse(Buffer.from(payload['cards.json']))){
  index(byId,c.externalIDs?.ygoprodeck?.id,c);
  for(const id of c.passwords||[])index(byId,Number(id),c);
  index(byKonami,c.externalIDs?.dbID,c);
 }
 return {byId,byKonami};
}
function complete(cards,primary,index,code){
 const rows={...primary};
 let added=0,corrected=0;
 for(const card of cards){
  if(card.historicalAlias)continue;
  const kid=card.misc_info?.[0]?.konami_id;
  const byId=index.byId.get(card.id),byDatabase=index.byKonami.get(kid);
  if(byId&&byDatabase&&byId!==byDatabase)continue;
  const c=byId||byDatabase;
  const local=c?.text?.[code],en=c?.text?.en,db=c?.externalIDs?.dbID;
  if(!local?.name||!local.effect?.trim()||!en?.name)continue;
  if(kid&&db&&kid!==db)continue;
  if(normalize(en.name)!==normalize(card.name)&&!(kid&&kid===db&&byId))continue;
  if(['atk','def'].some(k=>Number.isFinite(c[k])&&Number.isFinite(card[k])&&c[k]!==card[k]))continue;
  const old=rows[card.id];
  const pend=card.type?.includes('Pendulum');
  if(old?.desc&&old.name){
   if(!pend||!local.pendulumEffect||normalize(old.name)!==normalize(local.name))continue;
   if(old.pend_desc&&normalize(old.pend_desc)!==normalize(card.pend_desc)&&normalize(old.pend_desc)!==normalize(en.pendulumEffect))continue;
   corrected++;
  }else{
   if(pend&&!local.pendulumEffect)continue;
   added++;
  }
  const name=old?.name||local.name;
  if(pend){
   const pend_desc=local.pendulumEffect,monster_desc=old?.monster_desc||local.effect;
   rows[card.id]={name,desc:'[ Pendulum Effect ]\n'+pend_desc+'\n\n[ Monster Effect ]\n'+monster_desc,pend_desc,monster_desc};
  }else rows[card.id]={name,desc:local.effect};
 }
 return {rows,added,corrected};
}
module.exports={indexCards,complete};
