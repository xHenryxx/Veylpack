export const markets=['TCG','OCG','MD'];
export function preferences(){
 try{const saved=JSON.parse(localStorage.getItem('markets'));if(Array.isArray(saved))return markets.filter(m=>saved.includes(m))}catch{}
 return ['TCG'];
}
import {productName as norm,printKey,finishKey} from './printings.mjs';
export function enrich(db,extra){
 const report={checked:0,duplicates:0,added:0,unmatched:0,dates:0,confirmed:0,pending:0};
 const indexes=new Map(),byKonami=new Map(),byEnglish=new Map();
 function record(index,id,c){
  if(id)index.set(id,index.has(id)?null:c);
 }
 for(const c of db.cardsById.values())if(!c.legacyOnly){
  record(byKonami,c.misc_info?.[0]?.konami_id,c);
  record(byEnglish,norm(c.name),c);
 }
 function resolve([id,,,art,konami,english]){
  const original=db.cardsById.get(String(id));
  const named=byEnglish.get(norm(english||''));
  const conflict=konami&&original?.misc_info?.[0]?.konami_id&&konami!==original.misc_info[0].konami_id;
  const found=byKonami.get(konami)||named||(!conflict&&!original?.legacyOnly&&original);
  if(found&&found.id!==original?.id)report.remapped=(report.remapped||0)+1;
  return found;
 }
 const references=['fandom','yugipedia'].map(site=>[site,new Map((extra?.[site]?.pages||[]).map(([id,title])=>[norm(title),id]))]);
 function add(key,c){
  if(!indexes.has(key))indexes.set(key,new Set());
  const seen=indexes.get(key),id=printKey(c);
  if(seen.has(id))return false;
  seen.add(id);
  if(!db.cardsBySet.has(key))db.cardsBySet.set(key,[]);
  db.cardsBySet.get(key).push(c);return true;
 }
 for(const [key,list] of db.cardsBySet){
  db.cardsBySet.set(key,[]);
  for(const c of list){report.checked++;if(!add(key,c))report.duplicates++}
 }
 for(const x of extra?.sets||[]){
  const name=x.format==='TCG'?x.name:x.name+' · '+x.format,key=norm(name);
  const known=db.productsByName.get(key);
  const date=(x.region==='jp'&&extra.dates?.[x.pid])||x.date;
  if(x.region==='jp'&&extra.dates?.[x.pid]&&date!==x.date)report.dates++;
  if(known&&!known.tcg_date&&date){known.tcg_date=date;known.dateRegion=x.dateRegion;}
  if(known&&!known.set_image&&extra.covers?.[x.format+':'+x.name])known.cover=extra.covers[x.format+':'+x.name];
  const existing=db.cardsBySet.get(key)||[];
  if(known&&!existing.length&&x.prints.length){
   if(!x.prints.some(p=>p[1]&&resolve(p))){report.pending++;continue}
   known.catalogOnly=true;known.format=x.format;
  }
  const byCard=new Map(),byFinish=new Map();
  for(const c of existing){
   const code=c.pulledSetCode||'';
   const finish=finishKey(c.pulledRarity);
   byCard.set([c.id,code,finish].join('|'),c);
   byFinish.set([c.id,finish].join('|'),c);
   for(const alias of c.regionalCodes||[])byCard.set([c.id,alias,finish].join('|'),c);
  }
  const codes=new Set(existing.map(c=>c.pulledSetCode).filter(Boolean));
  const rows=[];
  for(const print of x.prints){
   const [,,code,art,,,image]=print,c=resolve(print),id=c?.id;
   const md=c?.misc_info?.[0]?.md_rarity;
   const r=print[1]||(x.format==='MD'&&/^(N|R|SR|UR)$/.test(md)?'MD '+md:null);
   if(!c||c.legacyOnly||!r){report.unmatched++;continue}
   const artId=image&&c.card_images?.some(i=>i.id===image)?image:undefined;
   const same=byCard.get([id,code,finishKey(r)].join('|'))||(!code&&byFinish.get([id,finishKey(r)].join('|')));
   if(same&&(!artId||artId===(same.artId||same.card_images?.[0]?.id))){if(print[7]>1)same.quantity=print[7];report.confirmed++;continue}
   if(code&&codes.has(code)&&!existing.some(e=>e.id===id&&e.pulledSetCode===code)){report.conflicts=(report.conflicts||0)+1;continue}
   rows.push({...c,pulledRarity:r,pulledSetCode:code,artRef:art,artId,quantity:print[7],source:'YGOJSON',market:x.format});
  }
  if(!known&&!rows.length){report.pending++;continue}
  if(!known){
   const p={set_name:name,format:x.format,tcg_date:date||'',dateRegion:x.dateRegion,set_code:x.format+'-'+key,catalogOnly:true};
   db.productsByName.set(key,p);db.products.push(p);
  }
  const product=db.productsByName.get(key);
  // Keep the high-resolution local packaging separate from the catalog thumbnail.
  const keyArt=extra.covers?.[x.format+':'+x.name];
  if(keyArt)product.packArt=keyArt;
  product.packSize=x.prints.length;
  if(x.cover)product.packHint=x.cover.split('/').pop();
  if(product.catalogOnly&&!existing.length&&rows.length<x.prints.length)product.coverage=rows.length+'/'+x.prints.length;
  if(x.format!=='TCG'||!product.set_image){
   product.cover=extra.covers?.[x.format+':'+x.name];
   product.mdType=x.format==='MD'?extra.md?.[x.name]:null;
   delete product.coverId;
  }
  for(const c of rows)if(add(key,c))report.added++;
 }
 for(const [key,p] of db.productsByName){
  const cards=db.cardsBySet.get(key);
  if(!cards?.length)continue;
  p.references=Object.fromEntries(references.map(([site,lookup])=>[site,lookup.get(key.replace(/ · (ocg|md)$/,''))]).filter(([,id])=>id));
  for(const site of Object.keys(p.references))report[site]=(report[site]||0)+1;
  if(!p.catalogOnly&&(!Number.isFinite(Date.parse(p.tcg_date))||cards.filter(c=>c.source!=='YGOJSON').length<20)){p.catalogOnly=true;p.format='TCG'}

 }
 return report;
}
export function scope(db,selected){
 if(!db)return null;
 const productsByName=new Map(),cardsBySet=new Map();
 for(const [key,p] of db.productsByName){
  const cards=db.cardsBySet.get(key);
  if(!selected.includes(p.format||'TCG')||!cards?.length)continue;
  productsByName.set(key,p);cardsBySet.set(key,cards);
 }
 return {...db,products:[...productsByName.values()],productsByName,cardsBySet};
}
