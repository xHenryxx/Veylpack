'use strict';
const assert=require('node:assert/strict');
const {enrich}=require('../frontend/src/markets.mjs');
const {productName,printKey,copies,finishKey}=require('../frontend/src/printings.mjs');
const {displayMeta,indexGallery,cardChance}=require('../frontend/src/gallery.mjs');
module.exports=function verifyCatalog(cards,products,sets){
 const db={cardsById:new Map(cards.map(c=>[String(c.id),c])),products:[...products],productsByName:new Map(products.map(p=>[productName(p.set_name),{...p}])),cardsBySet:new Map()};
 for(const c of cards)for(const r of c.card_sets||[]){
  const k=productName(r.set_name);
  if(!db.cardsBySet.has(k))db.cardsBySet.set(k,[]);
  db.cardsBySet.get(k).push({...c,pulledSetCode:r.set_code,pulledRarity:r.set_rarity,artId:r.artId||r.image_id,quantity:r.quantity,regionalCodes:r.regionalCodes});
 }
 const report=enrich(db,{sets,md:require('../desktop/md-types.json')});
 const summary={},examples=[];
 for(const [name,list] of db.cardsBySet){
  const format=db.productsByName.get(name)?.format||'TCG';
  const tally=summary[format]??={products:0,prints:0,extraCopies:0,variants:0};
  tally.products++;tally.prints+=list.length;
  assert.equal(new Set(list.map(printKey)).size,list.length,'Repeated printing in '+name);
  const known=new Map();
  for(const c of list){
   const key=c.id+'|'+finishKey(c.pulledRarity);
   tally.extraCopies+=copies(c)-1;
   if(known.has(key)){
    tally.variants++;
    examples.push([format,name,c.name,c.pulledRarity,known.get(key).pulledSetCode,c.pulledSetCode]);
   }
   known.set(key,c);
  }
 }
 const lob=db.cardsBySet.get('legend of blue eyes white dragon');
 const counts=Object.fromEntries(Object.entries(Object.groupBy(lob,c=>displayMeta(c.pulledRarity).name)).map(([r,list])=>[r,list.length]));
 console.log(JSON.stringify({summary,report,counts}));
 if(process.env.VEYLPACK_AUDIT)require('node:fs').writeFileSync('build-cache/variants.json',JSON.stringify(examples));
 for(const format of ['TCG','OCG','MD'])assert(summary[format]?.prints>10000);
 assert.equal(lob.length,126);assert.equal(counts['Secret Rare'],2);assert.equal(counts['Ultra Rare'],10);
 const gallery=indexGallery(db,{},cards=>Object.entries(Object.groupBy(cards,c=>displayMeta(c.pulledRarity).name)));
 for(const row of gallery){
  assert(row.rate>0&&row.rate<=1,'Missing rate for '+row.name);
  for(const set of row.sets)for(const card of set.cards){
   const chance=cardChance(set,card);
   assert(chance>0&&chance<=set.rate&&set.rate<=1,'Invalid chance '+set.product.set_name+' '+row.name);
  }
 }
 console.log('Checked gallery rates across '+gallery.length+' finishes');
 return db;
};
