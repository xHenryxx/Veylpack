const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chooseProfile,pruneFaces,previousBuilds,maintain}=require('../desktop/profile.cjs');
const {inventory}=require('../desktop/localization/storage.cjs');
const {atomicWrite}=require('../desktop/cache');
async function sandbox(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vp-qa-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 return dir;
}
test('legacy migration preserves user state, leaves ambiguous directories and is idempotent',async t=>{
 const local=await sandbox(t),old=path.join(local,'YGOPRODeck Drafter');
 await atomicWrite(path.join(old,'ygo-data','session.json'),'{"deck":[42]}');
 await atomicWrite(path.join(old,'runtime','0123456789abcdef','deck.ydk'),'42');
 const profile=chooseProfile(local);
 assert.equal(chooseProfile(local),profile);
 assert.equal(previousBuilds(profile).length,0);
 await maintain(profile);
 assert.equal(await fs.readFile(path.join(profile,'ygo-data','session.json'),'utf8'),'{"deck":[42]}');
 assert.equal(await fs.readFile(path.join(profile,'runtime','0123456789abcdef','deck.ydk'),'utf8'),'42');
 await atomicWrite(path.join(old,'ygo-data','session.json'),'untouched');
 assert.equal(chooseProfile(local),profile);
 assert.equal(await fs.readFile(path.join(old,'ygo-data','session.json'),'utf8'),'untouched');
});
test('retire a prior face only when its matching replacement is complete',async t=>{
 const root=await sandbox(t),images=path.join(root,'images');
 const old='2-3-12345678901234567890.webp',current='2-3-00000000000000000000.webp';
 await atomicWrite(path.join(images,old),'original');
 await atomicWrite(path.join(images,current),'corrupt');
 assert.equal(await pruneFaces(root,{'2-3':current}),0);
 const bytes=await require('sharp')({create:{width:950,height:900,channels:3,background:'blue'}}).webp().toBuffer();
 await atomicWrite(path.join(images,current),bytes);
 assert.equal(await pruneFaces(root,{'2-3':current}),1);
 assert.deepEqual(await fs.readdir(images),[current]);
});
test('storage distinguishes program, portable, language and hard links',async t=>{
 const dir=await sandbox(t),root=path.join(dir,'root'),portable=path.join(dir,'portable.exe');
 const file=path.join(root,'profile','ygo-data','languages','it','x');
 await atomicWrite(file,'123');await fs.link(file,file+'2');
 await atomicWrite(portable,'12345');await atomicWrite(path.join(root,'app','program'),'12');
 const inv=await inventory(root,{portable,runtime:path.join(root,'app')});
 assert.equal(inv.bytes,10);assert.equal(inv.languages.it,3);assert.equal(inv.runtime,2);assert.equal(inv.portable,5);
});
test('partial regional list retains the correct alternate image with an explicit coverage label',async()=>{
 const {enrich,scope}=await import('../frontend/src/markets.mjs');
 const db={products:[],productsByName:new Map(),cardsBySet:new Map(),cardsById:new Map([['1',{id:1,name:'A',card_images:[{id:1},{id:2}]}]])};
 enrich(db,{sets:[{format:'OCG',region:'jp',date:'2020-03-01',name:'Box',prints:[[9,'Super Rare','A','uuid',null,'A',2],[8,'Rare','B']]}]});
 const result=scope(db,['OCG']);
 assert.equal(result.products[0].coverage,'1/2');assert.equal(result.products[0].catalogOnly,true);
 assert.equal([...result.cardsBySet.values()][0][0].artId,2);
 assert.equal(scope(db,['TCG']).products.length,0);
});
test('distinct colors, normalized foil names and MD labels',async()=>{
 const {displayMeta,mdOdds}=await import('../frontend/src/gallery.mjs');
 const {profiles}=await import('../frontend/src/foil/materials.js');
 assert.equal(displayMeta('Rare wedgewood Rare').group,'SPECIAL');
 assert.equal(displayMeta('Extra Secret Parallel Rare').name,'Extra Parallel Rare');
 assert.equal(profiles['Ghost Rare'],profiles['Holographic Rare']);
 assert.notEqual(profiles['Ultra green'][0],profiles['Ultra blue'][0]);
 assert.match(mdOdds({mdType:'Secret'},'MD UR').kind,/^EST/);
});
