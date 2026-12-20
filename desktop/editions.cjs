// English TCG and one regional OCG checklist per set. Keep source IDs for future reconciliation.
const fs=require('node:fs'),path=require('node:path');
const {Worker,isMainThread,workerData}=require('node:worker_threads');
const labels={common:'Common',shortprint:'Short Print',rare:'Rare',super:'Super',ultra:'Ultra',secret:'Secret',ultimate:'Ultimate',ghost:'Ghost',collectors:'Collector’s',gold:'Gold',premiumgold:'Premium Gold',goldghost:'Ghost/Gold',goldsecret:'Gold Secret',platinum:'Platinum',platinumsecret:'Platinum Secret',starlight:'Starlight',prismaticsecret:'Prismatic Secret','25thsecret':'Quarter Century Secret','10000secret':'10000 Secret','20thsecret':'20th Secret',ultrasecret:'Ultra Secret',extrasecret:'Extra Secret',pharaohs:'Pharaoh’s',millenium:'Millennium',milleniumgold:'Millennium Gold',milleniumultra:'Millennium Ultra',milleniumsecret:'Millennium Secret',starfoil:'Starfoil',shatterfoil:'Shatterfoil',mosaic:'Mosaic',commonparallel:'Normal Parallel',superparallel:'Super Parallel',ultraparallel:'Ultra Parallel',secretparallel:'Secret Parallel',rareparallel:'Rare Parallel',ghostparallel:'Ghost Parallel',extrasecretparallel:'Extra Secret Parallel',dtpc:'Duel Terminal Normal Parallel',dtrpr:'Duel Terminal Rare Parallel',dtupr:'Duel Terminal Ultra Parallel',dtspr:'Duel Terminal Super Parallel',dtscpr:'Duel Terminal Secret Parallel',dtpsp:'Duel Terminal Parallel Short Print',kccommon:'Kaiba Corporation Common',kcultra:'Kaiba Corporation Ultra',kcrare:'Kaiba Corporation'};
function compile(data){
 const files=require('fflate').unzipSync(data,{filter:f=>/^(cards|sets)\.json$/.test(f.name)&&f.originalSize<260000000});
 const read=k=>JSON.parse(Buffer.from(files[k+'.json']).toString());
 const cards=new Map(read('cards').map(c=>[c.id,[c.externalIDs?.ygoprodeck?.id||Number(c.passwords?.[0]),c.masterDuel?.rarity,c.externalIDs?.dbID,c.text?.en?.name,
    new Map((c.images||[]).map(i=>[i.id,Number(i.card?.match(/\/(\d+)\.jpg$/)?.[1])||null]))]]));
 const result=[];
 for(const x of read('sets')){
  for(const [format,locales] of [['TCG',['en','na','eu','oc','it','fr','de','sp','pt','fc']],['OCG',['jp','ae','kr','sc','tc']],['MD',['md']]]){
   const parts=x.contents.filter(c=>c.formats.includes(format==='MD'?'masterduel':format.toLowerCase()));
   const region=locales.find(l=>parts.some(c=>c.cards.length&&(l==='md'||c.locales?.includes(l))));
   if(!region||!x.name.en)continue;
   const loc=x.locales?.[region]||{},prints=[];
   for(const c of parts.filter(c=>region==='md'||c.locales?.includes(region))){
    for(const p of c.cards){
     const [id,md,dbID,english,art]= cards.get(p.card)||[];
     let r=labels[p.rarity];
     if(r&&!['Common','Short Print','Rare'].includes(r))r+=' Rare';
     if(!r&&/^(rare|ultra|secret)-[a-z]+$/.test(p.rarity))r=labels[p.rarity.split('-')[0]]+' '+p.rarity.split('-')[1]+' Rare';
     if(format==='MD')r=md?'MD '+md.toUpperCase():null;
     prints.push([id,r,p.suffix?(loc.prefix||'')+p.suffix:'',p.image||'',dbID,english,art?.get(p.image)]);
    }
   }
   const cover=loc.image||parts.find(p=>region==='md'||p.locales?.includes(region))?.image;
   // Some English reprints have no dated English row. Keep the actual
   // alternate TCG territory alongside its date, never mix an OCG date in.
   const dated=locales.filter(l=>parts.some(c=>c.locales?.includes(l))&&x.locales?.[l]?.date)
     .sort((a,b)=>x.locales[a].date.localeCompare(x.locales[b].date));
   const dateRegion=!loc.date&&!x.date&&format==='TCG'?dated[0]:undefined;
   const date=loc.date||x.date||x.locales?.[dateRegion]?.date;
   const anniversary=format==='TCG'&&date==='2023-04-20'&&
     ['Dark Crisis','Legend of Blue Eyes White Dragon','Metal Raiders',"Pharaoh's Servant",'Spell Ruler','Invasion of Chaos'].includes(x.name.en);
   const name=anniversary?x.name.en+' (25th Anniversary Edition)':x.name.en;
   result.push({format,cover,name,date,dateRegion,pid:loc.externalIDs?.dbIDs?.[0],region,prints});
  }
 }
 if(result.length<2000)throw Error('Incomplete source');
 return result;
}
function dates(html){
 return Object.fromEntries([...html.matchAll(/class="time">\s*(\d{4}\/\d\d\/\d\d)[\s\S]{1,1400}?pid=(\d+)/g)].map(m=>[m[2],m[1].replaceAll('/','-')]));
}
const wiki=require('./wiki.cjs');
function load(root){
 for(const file of [path.join(root,'editions.json'),process.env.VEYLPACK_PUBLISHED&&path.join(process.env.VEYLPACK_PUBLISHED,'index.json'),process.env.YGO_TEST&&path.join(__dirname,'editions.json')]){
  if(!file)continue;
  try{const db=JSON.parse(fs.readFileSync(file,'utf8'));if(db.sets?.length)return db}catch{}
 }
 return {sets:[]};
}
function client(root,legacy){
 const db=load(root);
 const covers=require('./covers.cjs').register(db.sets,legacy);
 return {...db,covers,md:require('./md-types.json')};
}
let pending;
function refresh(root){
 return pending??=update(root).finally(()=>{pending=null});
}
async function update(root){
 const write=require('./cache').atomicWrite;
 const file=path.join(root,'edition-revisions.json');
 let rev={};try{rev=JSON.parse(await fs.promises.readFile(file))}catch{}
 const db=load(root);
 if(!db.sets.length||db.schema!==4)delete rev.archive;
 else if(!rev.archiveError&&Date.now()-rev.checked<86400000)return false;
 const get=async(url,key)=>{
  for(let i=0;i<2;i++)try{
   const r=await fetch(url,{headers:rev[key]?{'If-None-Match':rev[key]}:{},signal:AbortSignal.timeout(45000)});
   if(r.status===304)return;
   if(!r.ok)throw Error(String(r.status));
   return r;
  }catch(e){if(i)throw e;await new Promise(r=>setTimeout(r,1500))}
 };
 const jobs={
  ja:'https://www.db.yugioh-card.com/yugiohdb/card_list.action?request_locale=ja',
  fandom:null,yugipedia:null,
  archive:'https://github.com/iconmaster5326/YGOJSON/releases/download/v1/aggregate.zip'
 };
 let changed=false;
 await Promise.all(Object.entries(jobs).map(async([key,url])=>{
  try{
   if(wiki.topics[key]){
    db[key]=await wiki.update(root,key,db[key]);changed=true;
    delete rev[key+'Error'];return;
   }
   const r=await get(url,key);if(!r)return;
   if(key==='archive'){
    const data=new Uint8Array(await r.arrayBuffer());
    const hash=require('crypto').createHash('sha256').update(data).digest('hex');
    if(hash!==db.hash||db.schema!==4){
     db.sets=await new Promise((resolve,reject)=>{
      const w=new Worker(__filename,{workerData:data,transferList:[data.buffer]});
      w.once('message',resolve);w.once('error',reject);
     });
     db.schema=4;db.hash=hash;changed=true;
    }
   }else if(key==='ja'){
    const d=dates(await r.text());if(Object.keys(d).length>300){db.dates=d;changed=true}
   }
   rev[key]=r.headers.get('etag');delete rev[key+'Error'];
  }catch(e){rev[key+'Error']=e.message}
 }));
 if(changed)await write(path.join(root,'editions.json'),JSON.stringify(db));
 await write(file,JSON.stringify({...rev,checked:Date.now()}));
 return changed;
}
if(!isMainThread&&workerData instanceof Uint8Array)require('node:worker_threads').parentPort.postMessage(compile(workerData));
module.exports={compile,dates,refresh,load,client};
