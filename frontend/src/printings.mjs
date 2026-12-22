import {displayMeta} from './gallery.mjs';

export const productName=s=>String(s||'').trim().toLowerCase().replace(/[“”]/g,'"').replace(/&amp;/g,'&').replace(/[’‘]/g,"'").replace(/\s+/g,' ');
export const finishKey=r=>/pharaoh/i.test(r)?productName(r).replace(/[’']/g,''):displayMeta(r).canonical;
export const printKey=c=>[c.id,finishKey(c.printFinish||c.pulledRarity),c.pulledSetCode||'',c.artId||c.artRef||''].join('|');
export const copies=c=>Number.isSafeInteger(c.quantity)&&c.quantity>0?c.quantity:1;

// The same card may be numbered differently in Europe and North America.
// Match within one product, finish and illustration. Sub-series such as
// ENA01 and ENB01, and separate numbers in a single checklist, are distinct.
function territory(code){
 const hit=/^(.+)-(EN|E|IT|DE|FR|SP|PT|ES|AE|JP|JA|KR|SC|TC)?(\d+)$/i.exec(code);
 return hit?{prefix:hit[1],region:hit[2]?.toUpperCase()||'NA'}:null;
}
export function normalizeCatalog(cards,sets){
 const source=new Map(),stats={regional:0,repeated:0,corrected:0,quantities:0};
 for(const set of sets){
  const seen=new Map(),name=productName(set.name);
  for(const p of set.prints){
   const key=JSON.stringify([p[4]||p[0]||p[5],p[1]&&finishKey(p[1]),p[2],p[6]||p[3],p[8]]);
   const other=seen.get(key);
   if(other){
    if(p[7]>1)other[7]=Math.max(p[7],other[7]||1);
    stats.repeated++;continue;
   }
   seen.set(key,p);
   if(p[7]>1)stats.quantities++;
   if(set.format!=='TCG'||!p[0]||!p[1])continue;
   if(!source.has(name))source.set(name,{prints:new Map(),codes:new Map()});
   const {prints,codes}=source.get(name);
   const id=p[0]+'|'+finishKey(p[1]);
   if(!prints.has(id))prints.set(id,[]);
   prints.get(id).push(p);
   if(p[2])codes.set(p[2],p[0]);
  }
  set.prints=[...seen.values()];
 }
 for(const card of cards){
  if(!card.card_sets)continue;
  const groups=new Map(),plain=new Map();
  // Short prints use the same physical finish as Common. Resolve conflicting
  // classifications only when the independent checklist confirms one.
  for(const row of card.card_sets){
   if(!/^(Common|Short Print|Super Short Print)$/.test(row.set_rarity))continue;
   const name=productName(row.set_name);
   if(source.get(name)?.prints.get(card.id+'|'+finishKey(row.set_rarity))?.some(p=>p[2]===row.set_code))
    plain.set([name,territory(row.set_code)?.prefix||row.set_code,row.artId||row.image_id||''].join('|'),row.set_rarity);
  }
  for(const row of card.card_sets){
   const name=productName(row.set_name),id=card.id+'|'+finishKey(row.set_rarity);
   const other=plain.get([name,territory(row.set_code)?.prefix||row.set_code,row.artId||row.image_id||''].join('|'));
   if(other&&other!==row.set_rarity&&/^(Common|Short Print|Super Short Print)$/.test(row.set_rarity)&&
     !source.get(name).prints.has(id)){stats.corrected++;continue;}
   const key=[name,id,row.artId||row.image_id||''].join('|');
   if(!groups.has(key))groups.set(key,{name,id,rows:[]});
   groups.get(key).rows.push(row);
  }
  card.card_sets=[];
  for(const {name,id,rows} of groups.values()){
   const ref=source.get(name),prints=ref?.prints.get(id)||[];
   const codes=new Set(prints.map(p=>p[2]).filter(Boolean));
   const confirmed=rows.some(r=>codes.has(r.set_code));
   const unique=new Map();
   for(const row of rows){
    if(confirmed&&!codes.has(row.set_code)&&(ref.codes.has(row.set_code)&&ref.codes.get(row.set_code)!==card.id||
     !row.artId&&!row.image_id&&prints.some(p=>{
      const a=territory(p[2]),b=territory(row.set_code);
      return a&&(!b||a.prefix!==b.prefix&&(/\d+$/.exec(row.set_code)?.[0]===/\d+$/.exec(p[2])?.[0]||row.set_code.length<p[2].length)||a.prefix===b.prefix&&a.region===b.region&&row.set_code.length<p[2].length);
     }))){
     stats.corrected++;continue;
    }
    if(unique.has(row.set_code)){stats.repeated++;continue;}
    unique.set(row.set_code,row);
   }
   const variants=[...unique.values()];
   const rank=r=>codes.has(r.set_code)?0:territory(r.set_code)?.region==='EN'?1:territory(r.set_code)?.region==='NA'?2:3;
   const keep=[];
   for(const r of variants.sort((a,b)=>rank(a)-rank(b))){
    const a=territory(r.set_code);
    const same=a&&keep.find(k=>{
     const b=territory(k.set_code);
     if(!b||a.prefix!==b.prefix||a.region===b.region)return false;
     if(codes.has(r.set_code)&&codes.has(k.set_code))return false;
     return !k.regionalCodes?.some(c=>territory(c)?.region===a.region);
    });
    if(same){
     same.regionalCodes=[...new Set([...(same.regionalCodes||[]),r.set_code])];
     stats.regional++;continue;
    }
    keep.push(r);
   }
   for(const r of keep){
    const p=prints.find(p=>p[2]===r.set_code);
    if(p?.[7]>1)r.quantity=p[7];
    if(!p&&prints.length===1&&keep.length===1&&prints[0][2]){
     const a=territory(r.set_code),b=territory(prints[0][2]);
     if(a&&b&&a.prefix===b.prefix&&a.region!==b.region){
      r.regionalCodes=[...new Set([...(r.regionalCodes||[]),r.set_code])].filter(code=>code!==prints[0][2]);
      r.set_code=prints[0][2];
      if(prints[0][7]>1)r.quantity=prints[0][7];
     }
    }
    card.card_sets.push(r);
   }
  }
 }
 return stats;
}
