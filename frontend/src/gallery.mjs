import {RARITY_DEFINITIONS as pool,getRarityMeta,normalizeRarityKey as key} from './packMetadata.mjs';
import {resolvePackModel} from './packCollation.mjs';
import {normalizeName,isFixedProduct,productProfile} from './packProfiles.mjs';
export const categories={
 'PREMIUM':{
  'Ultimate Rare':'Ultimate',
  'Prismatic Ultimate Rare':'Prismatic|Ultimate',
  'Collector’s Rare':'Collector',
  'Prismatic Collector’s Rare':'Prismatic|Collector',
  'Collectors Prismatic Rare':'Collector|Prismatic',
  'Ghost Rare':'Ghost',
  'Holographic Rare':'Holographic',
  'Starlight Rare':'Starlight'
 },
 'SECRET':{
  'Secret Rare':'Secret',
  'Ultra Secret Rare':'Ultra|Secret',
  'Extra Secret Rare':'Extra|Secret',
  'Prismatic Secret Rare':'Prismatic|Secret',
  'Quarter Century Secret Rare':'Quarter|Century|Secret',
  '10000 Secret Rare':'10000|Secret'
 },
 'GOLD & PLATINUM':{
  'Gold Rare':'Gold',
  'Premium Gold Rare':'Premium|Gold',
  'Gold Secret Rare':'Gold|Secret',
  'Ghost/Gold Rare':'Ghost|Gold',
  'Millennium Gold Rare':'Millennium|Gold',
  'Platinum Rare':'Platinum',
  'Platinum Secret Rare':'Platinum|Secret',
  'Platinum Ultimate Rare':'Platinum|Ultimate'
 },
 'SPECIAL':{
  'Starfoil Rare':'Starfoil',
  'Shatterfoil Rare':'Shatterfoil',
  'Mosaic Rare':'Mosaic',
  'Pharaoh’s Rare':'Pharaoh’s',
  'Millennium Rare':'Millennium',
  'Black Rare':'Black',
  'Kaiba Corporation Rare':'Kaiba|Corporation',
  'Rush Rare':'Rush',
  'Over Rush Rare':'Over|Rush'
 },
 'PARALLEL':{
  'Parallel Rare':'Parallel',
  'Normal Parallel Rare':'Normal|Parallel',
  'Super Parallel Rare':'Super|Parallel',
  'Ultra Parallel Rare':'Ultra|Parallel',
  'Secret Parallel Rare':'Secret|Parallel',
  'Extra Parallel Rare':'Extra|Parallel',
  'Duel Terminal Parallel Rare':'Duel Terminal|Parallel',
  'Duel Terminal Normal Parallel Rare':'Duel Terminal|Normal|Parallel',
  'Duel Terminal Rare Parallel Rare':'Duel Terminal|Parallel',
  'Duel Terminal Super Parallel Rare':'Duel Terminal|Super|Parallel',
  'Duel Terminal Ultra Parallel Rare':'Duel Terminal|Ultra|Parallel'
 },
 'STANDARD':{
  'Common':'Common',
  'Short Print':'Short|Print',
  'Super Short Print':'Super|Short|Print',
  'Normal Rare / N Rarity':'Normal',
  'Rare':'',
  'Super Rare':'Super',
  'Ultra Rare':'Ultra'
 }
};
const extras={
 'Ghost/Gold Rare':['GGR',39.5,'Ghost Gold Rare'],
 'Ultra Secret Rare':['USR',26.5],
 '10000 Secret Rare':['10K',42,'Ten Thousand Secret Rare'],
 'Super Short Print':['SSP',2.5],
 'Normal Rare / N Rarity':['NR',3,'Normal Rare','N Rarity','N Rare'],
 'Duel Terminal Normal Parallel Rare':['DTNPR',5.1,'Duel Terminal Normal Rare Parallel Rare'],
 'Duel Terminal Rare Parallel Rare':['DTRPR',12.1],
 'Duel Terminal Super Parallel Rare':['DTSPR',17.1],
 'Duel Terminal Ultra Parallel Rare':['DTUPR',20.1]
};
const additions={
 '20th Secret Rare':['SECRET','20th|Secret','20ScR',41],
 'Millennium Ultra Rare':['SPECIAL','Millennium|Ultra','MUR',21],
 'Millennium Secret Rare':['SPECIAL','Millennium|Secret','MScR',28],
 'Kaiba Corporation Common Rare':['SPECIAL','Kaiba|Corporation|Common','KCC',5],
 'Kaiba Corporation Ultra Rare':['SPECIAL','Kaiba|Corporation|Ultra','KCU',22],
 'Duel Terminal Secret Parallel Rare':['PARALLEL','Duel Terminal|Secret|Parallel','DTScPR',27],
 'Rare Parallel Rare':['PARALLEL','Parallel','RPR',12],
 'Ghost Parallel Rare':['PARALLEL','Ghost|Parallel','GPR',36,'Holographic Parallel Rare'],
 'Extra Parallel Rare':['PARALLEL','Extra|Secret|Parallel','ESPR',30,'Extra Secret Parallel Rare'],
 ...Object.fromEntries([['Ultra','blue'],['Ultra','green'],['Ultra','purple'],['Rare','copper'],['Rare','wedgewood'],['Secret','blue'],['Secret','red']].map(([base,color])=>[base+' '+color,['SPECIAL',base+'|'+color[0].toUpperCase()+color.slice(1),base==='Ultra'?'UR':base==='Secret'?'ScR':'R',base==='Ultra'?20:base==='Secret'?25:4.5,base+' '+color+' Rare',color+' '+base+' Rare']])),

 'Grand Master Rare':['PREMIUM','Grand|Master','GMR',43],
 'Duel Terminal Parallel Short Print':['PARALLEL','Duel Terminal|Parallel|Short|Print','DTPSP',6,'Duel Terminal Parallel Short Print Rare'],
 ...Object.fromEntries(['purple','red','blue','green'].map(color=>['Rare '+color,['SPECIAL',color[0].toUpperCase()+color.slice(1),'R',4.5,'Rare '+color+' Rare',color+' Rare']]))
};
const families=structuredClone(categories);
for(const [name,[group,tags,...meta]] of Object.entries(additions)){
 families[group][name]=tags;extras[name]=meta;
}
export function mdOdds(product,rarity,count){
 if(!['Secret','Selection'].includes(product?.mdType))return;
 if(product.coverage)count=undefined;
 const [base,last]=({'MD N':[.55,0],'MD R':[.35,.90],'MD SR':[.075,.075],'MD UR':[.025,.025]})[rarity]||[];
 if(!base)return;
 // One separately purchased pack. Only four featured slots in Secret Packs.
 const normal=product.mdType==='Secret'?3:7;
 const chance=f=>1-(1-base*f)**normal*(1-last*f);
 return {rate:chance(1),single:count?chance(1/count):undefined,kind:'EST · '+product.mdType+' · '+(normal+1)+'/8',source:'https://yugipedia.com/wiki/'+product.mdType+'_Pack'};
}
families['MASTER DUEL']={'MD N':'MD|Normal','MD R':'MD','MD SR':'MD|Super','MD UR':'MD|Ultra'};
const lookup=new Map(),entries=[];
for(const [group,rows] of Object.entries(families))for(const [name,labels] of Object.entries(rows)){
 const base=pool.find(r=>r.name===name);
 const [short,order,...aliases]=extras[name]||(name.startsWith("MD ")?[name.slice(3),['MD N','MD R','MD SR','MD UR'].indexOf(name)+1]:[base.short,base.order,...base.aliases.filter(a=>!extras[a]&&!a.startsWith('Duel Terminal'))]);
 if(name==='Collector’s Rare')aliases.push('Cr');
 if(name==='Pharaoh’s Rare')aliases.push('Secret Rare (Pharaoh’s Rare)','Secret Pharaoh’s Rare','Ultra Pharaoh’s Rare');
 const meta={name,group,short,order,aliases,tags:labels.split('|').filter(Boolean)};
 entries.push(meta);
 for(const a of [name,...aliases])lookup.set(key(a),meta);
}
const metaCache=new Map();
export function displayMeta(raw){
 if(metaCache.has(raw))return metaCache.get(raw);
 const value=resolveMeta(raw);
 value.canonical??=key(value.name);
 if(metaCache.size<1024)metaCache.set(raw,value);
 return value;
}
function resolveMeta(raw){
 const k=key(raw);
 if(!k||/^(new|new artwork|reprint|force smw|.*debut|\d+)$/.test(k))return lookup.get('common');
 return lookup.get(k)||{name:String(raw).trim(),group:'NEW',aliases:[],short:k.split(' ').map(w=>w[0]).join('').toUpperCase(),order:1,tags:k.replace(/duel terminal/g,'duel_terminal').split(' ').filter(w=>!['rare','rarity'].includes(w)).map(w=>w==='duel_terminal'?'Duel Terminal':w[0].toUpperCase()+w.slice(1))};
}
export const displayOrder=r=>displayMeta(r).order,displayShort=r=>displayMeta(r).short,displayClass=r=>'rarity-'+key(displayMeta(r).name).replaceAll(' ','-');
export const finish=c=>/secret.*pharaoh/i.test(c.pulledRarity||c.printFinish)?'Secret Pharaoh’s Rare':displayMeta(c.pulledRarity||c.rarity).name;
export function matches(row,query,tags){
 const q=key(query);
 return (!q||[row.name,...row.aliases,row.short].some(v=>key(v).includes(q)))&&tags.every(t=>row.tags.includes(t));
}
export const official={
 'Maximum Gold':'https://www.yugioh-card.com/en/products/mago/',
 'Maximum Gold: El Dorado':'https://www.yugioh-card.com/eu/product/maximum-gold-el-dorado/',
 'Premium Gold: Infinite Gold':'https://www.yugioh-card.com/en/products/past_products/premgold-3/',
 'Premium Gold: Return of the Bling':'https://www.yugioh-card.com/en/products/past_products/premgold-2/'
};
export function rateKind(model,rarity,p,name){
 if(!model||model.repaired.includes(rarity))return 'SIM';
 if(model.source==='documented_md')return model.family==='featured'?'DOC · 4/8':'DOC';
 if(model.source==='official_slots'&&p===1&&official[name])return 'KONAMI';
 if(model.source==='community_estimate_ygoprog')return 'EST · YGOProG';
 return 'SIM';
}
const galleries=new WeakMap();
// The UI and idle prefetch consume the same iterator. Opening the gallery
// mid-prefetch completes the remaining work without repeating any set.
function galleryWork(db,profiles,buildPool){
 let entry=galleries.get(db);
 if(!entry||entry.profiles!==profiles||entry.buildPool!==buildPool){
  entry={profiles,buildPool,iterator:compileGallery(db,profiles,buildPool)};
  if(db)galleries.set(db,entry);
 }
 return entry;
}
function advance(entry){
 const next=entry.iterator.next();
 if(next.done){entry.value=next.value;entry.iterator=null;}
}
export function indexGallery(db,profiles,buildPool){
 const entry=galleryWork(db,profiles,buildPool);
 while(entry.iterator)advance(entry);
 return entry.value;
}
export function prefetchGallery(db,profiles,buildPool){
 const entry=galleryWork(db,profiles,buildPool);
 let handle;
 const run=deadline=>{
  const end=performance.now()+4;
  while(entry.iterator&&deadline.timeRemaining()>1&&performance.now()<end)advance(entry);
  if(entry.iterator)handle=requestIdleCallback(run);
 };
 handle=requestIdleCallback(run);
 return ()=>cancelIdleCallback(handle);
}
function* compileGallery(db,profiles,buildPool){
 const rows=new Map(entries.map(r=>[key(r.name),{...r,sets:[],cards:[]}]));
 for(const [id,cards] of db?.cardsBySet||[]){
  yield;
  const product=db.productsByName.get(id)||{set_name:cards[0]?.card_sets?.find(s=>s.set_code===cards[0].pulledSetCode)?.set_name||id};
  const name=product.set_name,profile=productProfile(product,profiles);
  const groups=buildPool(cards,name),model=resolvePackModel(groups,profile,name);
  const comparable=!product.catalogOnly&&!!product.tcg_date&&cards.length>=20&&!isFixedProduct(profile,name)&&
    !/promo|prize|giveaway|special edition|box set|sneak peek|preview|tournament prize|championship series|duel terminal|advent calendar/i.test(name)&&
    (profile?.type==='core_booster'||['tournament','battle','rarity-collection','gold','mega','speed-tournament','duelist'].includes(model.family));
  const sets=new Map();
  for(const card of cards){
   const raw=card.pulledRarity,meta=displayMeta(raw);
   if(!card.id||!raw||meta.name==='Common'&&key(raw)!=='common')continue;
   const k=meta.canonical;
   if(!rows.has(k))rows.set(k,{...meta,cards:[],sets:[]});
   const row=rows.get(k);
   if(!sets.has(k)){
    const set={product,cards:[]};sets.set(k,set);row.sets.push(set);
   }
   sets.get(k).cards.push(card);row.cards.push(card);
  }
  for(const [k,set] of sets){
   const r=displayMeta(set.cards[0].pulledRarity).name;
   if(product.catalogOnly||product.format==='MD'||product.format==='OCG'){
    const n=groups.find(([a])=>a===r)?.[1]?.length;
    if(!n)continue;
    const chance=f=>1-model.slots.reduce((v,s)=>v*(1-(s.probabilities[r]||0)*f)**s.count,1);
    set.rate=isFixedProduct(profile,name)?1:chance(1);
    set.kind=rateKind(model,r,set.rate,name);
    if(!product.coverage)set.single=isFixedProduct(profile,name)?1:chance(1/n);
    set.source=model.source;
    continue;
   }
   const group=groups.find(([a])=>a===r)?.[1];
   if(set.cards.some(c=>c.source==="YGOJSON")||!comparable||!group||model.repaired.includes(r)||rows.get(k).group==='NEW'||r==='Common'&&k!=='common')continue;
   const ids=new Set(set.cards.map(c=>c.id));
   if(group.some(c=>ids.has(c.id)&&displayMeta(c.printFinish||c.pulledRarity).canonical!==k))continue;
   const chance=f=>1-model.slots.reduce((v,s)=>v*(1-(s.probabilities[r]||0)*f)**s.count,1);
   set.rate=chance(ids.size/group.length);set.kind=rateKind(model,r,set.rate,name);set.source=official[name]||model.source;
   if(ids.size===set.cards.length)set.single=chance(1/group.length);
  }
 }
 for(const [k,row] of rows){
  row.sets.sort((a,b)=>(b.product.tcg_date||'').localeCompare(a.product.tcg_date||''));
  const rates=row.sets.map(s=>s.rate).filter(p=>p>0);
  if(rates.length){
   row.rate=rates.reduce((a,b)=>a+b,0)/rates.length;
   const kinds=new Set(row.sets.filter(s=>s.rate>0).map(s=>s.kind));
   row.kind=kinds.size===1?[...kinds][0]:'SIM';
   if(row.group==='MASTER DUEL'&&kinds.size>1){row.rate=undefined;row.split=[...kinds].map(kind=>{const sets=row.sets.filter(s=>s.kind===kind);return [kind,sets.reduce((n,s)=>n+s.rate,0)/sets.length]})}
  }
 }
 const value=[...rows.values()].filter(r=>r.cards.length).sort((a,b)=>b.order-a.order);

 return value;
}
