const test=require('node:test'),assert=require('node:assert/strict');
const gallery=import('../frontend/src/gallery.mjs');
test('49 distinct gallery names and combined filters', async()=>{
 const {categories,displayMeta,matches}=await gallery;
 const names=Object.values(categories).flatMap(Object.keys);
 assert.equal(names.length,49);
 for(const name of names)assert.equal(displayMeta(name).name,name);
 for(const [a,b] of [['Gold','Secret'],['Prismatic','Secret'],['Ghost','Gold'],['Millennium','Gold'],['Duel Terminal','Super'],['Ultra','Secret'],['Quarter','Century']]){
  assert.equal(names.filter(n=>matches(displayMeta(n),'',[a,b])).length,1);
 }
 assert.equal(displayMeta('N Rarity').name,displayMeta('Normal Rare').name);
 assert.equal(displayMeta('Cr').name,'Collector’s Rare');
 assert.equal(displayMeta('Ghost Gold Rare').name,'Ghost/Gold Rare');
});
test('unknown prints remain accessible, promos are not estimated',async()=>{
 const {indexGallery}=await gallery;
 const db={cardsBySet:new Map([['demo',[{id:1,pulledRarity:'Experimental Foil'},{id:2,pulledRarity:'Ultra Rare'}]]]),productsByName:new Map([['demo',{set_name:'Promo'}]])};
 const rows=indexGallery(db,{},cards=>cards.map(c=>[c.pulledRarity,[c]]));
 assert.equal(rows.find(r=>r.group==='NEW').cards[0].id,1);
 assert.equal(rows.find(r=>r.name==='Ultra Rare').rate,undefined);
});
