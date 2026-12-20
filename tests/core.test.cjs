const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { atomicWrite, DataCache } = require('../desktop/cache');
const context={};test.before(async()=>{const {getRarityMeta}=await import('../frontend/src/packMetadata.mjs'),{getFallbackProfile}=await import('../frontend/src/packProfiles.mjs'),{resolvePackModel,samplePack}=await import('../frontend/src/packCollation.mjs');context.profile=getFallbackProfile;context.rarity=(c,n)=>getRarityMeta(c.pulledRarity||c.card_sets.find(s=>s.set_name===n)?.set_rarity).name;context.openPack=(cards,name,p)=>{const pools=new Map();for(const c of cards){const r=context.rarity(c,name);if(!pools.has(r))pools.set(r,[]);pools.get(r).push(c);}const g=[...pools];return samplePack(g,resolvePackModel(g,p,name));};});
const card = (id, rarity) => ({ id, name: String(id), pulledRarity: rarity, card_sets: [{ set_name: 'Test', set_rarity: 'Common' }, { set_name: 'Test', set_rarity: rarity }] });
test('A printing keeps its actual rarity even with multiple rarities in a set', () => {
  assert.equal(context.rarity(card(1, 'Ultra Rare'), 'Test'), 'Ultra Rare');
});
test('All core eras produce nine cards; unavailable chase rarities never appear', () => {
  const cards = ['Common','Rare','Super Rare','Ultra Rare','Secret Rare'].map((r,i) => card(i,r));
  for (const year of [2002,2005,2008,2012,2015,2016,2019,2021,2026]) {
    for (let i=0;i<2000;i++) {
      const pack = context.openPack(cards,'Test',context.profile(year));
      assert.equal(pack.length,9, `year ${year}`);
      assert.ok(pack.every(c=>cards.includes(c) || cards.some(x=>x.id===c.id && x.pulledRarity===c.pulledRarity)));
      if(year>=2016) assert.ok(pack.some(c=>['Super Rare','Ultra Rare','Secret Rare'].includes(c.pulledRarity)));
    }
  }
});
test('Duplicate copies survive opening', () => {
  const cards=[card(1,'Common'),card(2,'Rare')];
  const pack=context.openPack(cards,'Test',context.profile(2002));
  assert.equal(pack.filter(c=>c.id===1).length,8);
});
test('Estimated rare-slot distribution follows configured probability', () => {
  const cards=[card(1,'Common'),card(2,'Rare'),card(3,'Ultra Rare')];
  const profile={commonsPerPack:8,rareGuaranteed:false,foilExtra:false,pulls:{'Ultra Rare':0.25}};
  let hits=0;
  for(let i=0;i<20000;i++) if(context.openPack(cards,'Test',profile).some(c=>c.pulledRarity==='Ultra Rare')) hits++;
  assert.ok(Math.abs(hits/20000-.25)<.02);
});
test('Atomic writes and corrupt-cache fallback preserve readable data', async () => {
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'drafter-test-'));
  try {
    const seed=path.join(dir,'seed');const root=path.join(dir,'cache');
    await atomicWrite(path.join(seed,'cards.json'),JSON.stringify([{id:1}]));
    await atomicWrite(path.join(root,'cards.json'),'broken');
    const cache=new DataCache(root,seed);
    assert.deepEqual(await cache.read('cards.json'),[{id:1}]);
    await atomicWrite(path.join(root,'cards.json'),JSON.stringify([{id:2}]));
    assert.deepEqual(await cache.read('cards.json'),[{id:2}]);
    assert.ok(!(await fsp.readdir(root)).some(f=>f.endsWith('.tmp')));
  } finally { await fsp.rm(dir,{recursive:true,force:true}); }
});
test('Downloader rejects untrusted hosts before network access', async () => {
  const cache=new DataCache('unused','unused');
  await assert.rejects(cache.request('https://example.com/card.jpg',true),/not allowed/);
});
test('Incremental cache skips completed images and resumes missing ones', async () => {
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'drafter-resume-'));
  try {
    const root=path.join(dir,'cache');const seed=path.join(dir,'seed');
    const jpeg=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(200),Buffer.from([255,217])]);
    await atomicWrite(path.join(seed,'cards.json'),JSON.stringify([{id:1,card_images:[{id:1,image_url:'https://images.ygoprodeck.com/images/cards/1.jpg'},{id:2,image_url:'https://images.ygoprodeck.com/images/cards/2.jpg'}]}]));
    await atomicWrite(path.join(seed,'products.json'),'[]');
    await atomicWrite(path.join(seed,'cards/1.jpg'),jpeg);
    await atomicWrite(path.join(root,'manifest.json'),JSON.stringify({checkedAt:Date.now(),images:{}}));
    const cache=new DataCache(root,seed);const requests=[];
    cache.request=async(url)=>{requests.push(url);return jpeg;};
    await cache.update();assert.equal(requests.length,1);assert.ok(requests[0].endsWith('2.jpg'));
    const resumed=new DataCache(root,seed);resumed.request=async()=>{throw Error('Unexpected redownload');};
    await resumed.update();assert.equal(resumed.status.phase,'complete');
    await atomicWrite(path.join(root,'cards/2.jpg'),'corrupt');
    await cache.update();assert.equal(requests.length,2);
  } finally {await fsp.rm(dir,{recursive:true,force:true});}
});

test('Product availability is announced only after a successful download; failures are not completion', async () => {
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'veylpack-products-'));
  try {
    const root=path.join(dir,'cache'),seed=path.join(dir,'seed'),events=[];
    const jpeg=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(200),Buffer.from([255,217])]);
    await atomicWrite(path.join(seed,'cards.json'),JSON.stringify([{id:1}]));
    await atomicWrite(path.join(seed,'products.json'),JSON.stringify([{set_code:'TEST',set_image:'https://images.ygoprodeck.com/test.jpg'}]));
    await atomicWrite(path.join(root,'manifest.json'),JSON.stringify({checkedAt:Date.now(),images:{}}));
    const cache=new DataCache(root,seed,status=>events.push({...status}));
    cache.request=async()=>{throw Error('Network unavailable');};
    await cache.update();assert.equal(cache.status.phase,'offline');assert(!events.some(e=>e.productAvailable));
    cache.request=async()=>jpeg;await cache.update();
    assert.equal(cache.status.phase,'complete');assert(events.some(e=>e.productAvailable==='TEST'));
    assert.equal(cache.status.productsCompleted,1);assert.equal(cache.status.productsTotal,1);assert.equal(cache.status.cardsTotal,0);
  } finally {await fsp.rm(dir,{recursive:true,force:true});}
});
