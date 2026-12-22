// Maintenance only. Never fetch any assets or change the signed catalog.
const fs=require('node:fs'),path=require('node:path');
const root='build-cache/provider/';
const clean=s=>s.toLowerCase().replace(/ · (?:ocg|md)$/,'').replaceAll('’',"'").trim();
if(process.argv.includes('--compile')){
 const {unzipSync}=require('fflate');
 const zip=unzipSync(fs.readFileSync('build-cache/public-ygojson.zip'),{filter:f=>f.name==='sets.json'});
 const table={};
 for(const {name,contents} of JSON.parse(Buffer.from(zip['sets.json']))){
  if(!name.en)continue;
  for(const entry of contents){
   for(const market of ['TCG','OCG']){
    if(!entry.formats.includes(market.toLowerCase()))continue;
    const k=market+':'+clean(name.en);
    const packs=entry.packsPerBox;
    if(Number.isInteger(packs)&&packs>1&&(!table[k]||table[k]<0||entry.locales?.includes(market==='TCG'?'en':'jp')))table[k]=packs;
    else if(entry.distrobution==='preconstructed'&&!table[k])table[k]=-1;
   }
  }
 }
 fs.writeFileSync('frontend/src/opening/cartons.json',JSON.stringify(Object.fromEntries(Object.entries(table).sort(([a],[b])=>a<b?-1:1)),null,1)+'\n');
}
async function audit(){
 const {packageFor}=require('../frontend/src/opening/plan.mjs'),sharp=require('sharp');
 const {enrich,scope}=require('../frontend/src/markets.mjs'),{productName}=require('../frontend/src/printings.mjs');
 const {parseProductPullRates,productProfile}=require('../frontend/src/packProfiles.mjs');
 const profiles=parseProductPullRates(fs.readFileSync('frontend/public/packs_settings/product_pull_rates.txt','utf8'));
 const read=k=>JSON.parse(fs.readFileSync(root+k+'.json'));
 const raw=read('cards'),cards=raw.data||raw,products=read('products'),extra=read('editions');
 extra.covers=require('../desktop/covers.cjs').register(extra.sets,{});
 extra.md=require('../desktop/md-types.json');
 const db={cardsById:new Map(cards.map(c=>[String(c.id),c])),products,productsByName:new Map(products.map(p=>[productName(p.set_name),p])),cardsBySet:new Map()};
 for(const card of cards)for(const r of card.card_sets||[]){
  const k=productName(r.set_name);
  if(!db.cardsBySet.has(k))db.cardsBySet.set(k,[]);
  db.cardsBySet.get(k).push({...card,pulledRarity:r.set_rarity,pulledSetCode:r.set_code,quantity:r.quantity});
 }
 enrich(db,extra);
 const rows=[];
 for(const p of scope(db,['TCG','OCG','MD']).products){
  const files=[p.packArt&&'covers/'+p.packArt+'.webp',p.cover&&'covers/'+p.cover+'.webp','products/'+p.set_code+'.jpg'];
  const file=files.find(f=>f&&fs.existsSync(root+f));
  const {width,height}=file?await sharp(root+file).metadata():{};
  const spec=packageFor(p,productProfile(p,profiles),width/height);
  rows.push({name:p.set_name,market:spec.market,kind:spec.kind,reason:spec.reason,box:spec.perBox,file,width,height,prints:db.cardsBySet.get(productName(p.set_name)).length});
 }
 const totals=field=>Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r[field])).map(([k,a])=>[k,a.length]));
 fs.mkdirSync('test-artifacts',{recursive:true});
 fs.writeFileSync(path.join('test-artifacts','packaging.json'),JSON.stringify(rows,null,1));
 console.log({rows:rows.length,market:totals('market'),model:totals('kind'),reason:totals('reason'),withoutImage:rows.filter(r=>!r.file).length});
}
audit().catch(e=>{console.error(e);process.exitCode=1;});
