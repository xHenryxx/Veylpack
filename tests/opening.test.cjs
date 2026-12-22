const {test}=require('node:test');
const assert=require('node:assert/strict');
const {packageFor,planOpening,drawAt,locate,clipWaves}=require('../frontend/src/opening/plan.mjs');
const product=(name,patch={})=>({set_name:name,...patch});
test('packaging uses market, physical metadata, exact overrides and image aspect',()=>{
 const kind=(name,patch,profile,aspect)=>packageFor(product(name,patch),profile,aspect).kind;
 assert.equal(kind("Mystery Deck",{format:'MD',mdType:'secret'}),'digital');
 assert.equal(kind("Mystery",{packHint:'BoosterEN.png'}),'booster');
 assert.equal(kind("Mystery",{},{type:'structure_deck'}),'deck');
 assert.equal(kind("Mystery",{},{},.51),'booster');
 assert.equal(kind("Mystery"),'envelope');
 assert.equal(kind("Tin of Ancient Battles"),'tin');
 assert.equal(kind("2021 Tin of Ancient Battles Mega Pack"),'booster');
 assert.equal(kind("25th Anniversary Ultimate Kaiba Set · OCG",{format:'OCG'}),'case');
 assert.equal(kind("Millennium Box Gold Edition · OCG",{format:'OCG'}),'relic');
 assert.equal(kind("Deck Build Pack: Spirit Warriors"),'booster');
 assert.equal(kind("Starter Deck: Yugi"),'deck');
 assert.equal(kind("Structure Deck: Yugi Muto"),'deck');
 assert.equal(kind("Legendary Decks II"),'collection');
 assert.equal(kind('Unknown',{packaging:{kind:'case'}}),'case');
});
const row=(name,n,width,offset=0)=>({product:product(name),spec:packageFor(product(name)),first:offset,
 ends:Array.from({length:n},(_,i)=>offset+(i+1)*width)});
test('factory display is only a wrapper over the original individual pulls',()=>{
 const lob=row('Legend of Blue Eyes White Dragon',25,9);
 assert.equal(lob.spec.perBox,24);
 const plan=planOpening([lob,row('Starter Deck: Yugi',2,45,225)]);
 assert.equal(plan.count,27);
 assert.equal(plan.waves[0].display,24);
 assert.deepEqual(plan.waves.flatMap(w=>w.lanes.map(l=>l.index)),Array.from({length:27},(_,i)=>i));
 assert.equal(drawAt(plan,24).last,225);
 assert.equal(drawAt(plan,25).first,225);
 assert.equal(drawAt(plan,26).last,315);
 assert.equal(locate(plan,225),25);
 assert.equal(locate(plan,224),24);
 assert.equal(plan.waves.filter(w=>w.display).length,1);
});
test('twenty packs get twenty individual lanes, giant batches retain every draw',()=>{
 for(const size of [1,2,3,4,5,20,24,80,10000]){
  const p=planOpening([row('Test Pack',size,9)]);
  const lanes=p.waves.flatMap(w=>w.lanes);
  assert.ok(p.waves.length<=clipWaves&&p.waves.every(w=>w.lanes.length<=4));
  assert.equal(lanes.reduce((sum,l)=>sum+l.count,0),size);
  if(size<=24)assert.equal(lanes.length,size);
  assert.equal(drawAt(p,size-1).last,size*9);
  assert.equal(drawAt(p,0).first,0);
 }
});
test('variable draw sizes and repeated IDs preserve card references in order',()=>{
 const set=row('Random Pack',3,1);set.ends=[5,14,22];
 const cards=Array.from({length:22},(_,uid)=>({uid,id:7}));
 const plan=planOpening([set]);
 const seen=plan.waves.flatMap(w=>w.lanes.flatMap(l=>cards.slice(l.first,l.last)));
 assert.equal(seen.length,cards.length);
 seen.forEach((card,i)=>assert.equal(card,cards[i]));
});

const {Assembly,stride}=require('../frontend/src/opening/models.mjs');
const {models}=require('../frontend/src/opening/plan.mjs');
const fs=require('node:fs');
test('all packaging sequences stay within one bounded pair of instance buffers',()=>{
 const scene=new Assembly();
 const original=[scene.boxes,scene.sheets],paths=new Set();
 for(const kind of Object.keys(models)){
  const lanes=Array.from({length:kind==='display'?1:4},()=>({kind,cards:48,inserts:3}));
  const signature=[];
  for(const time of [0,.16,.265,.33,.41,.5,.61,.77,.94,1]){
   scene.build(lanes,time,16/9,kind==='display'?24:0);
   assert.equal(scene.depth,0);
   assert.ok(scene.nb>0);
   for(const [array,count] of [[scene.boxes,scene.nb],[scene.sheets,scene.ns]]){
    assert.ok(count*stride<=array.length);
    assert.ok(array.subarray(0,count*stride).every(Number.isFinite));
    signature.push(array.subarray(0,count*stride).reduce((a,b)=>a+b,0));
   }
  }
  paths.add(signature.join('|'));
 }
 assert.equal(scene.boxes,original[0]);assert.equal(scene.sheets,original[1]);
 assert.equal(paths.size,Object.keys(models).length);
});
test('a reclosed wrapper is never drawn across the fan after the tear',()=>{
 const scene=new Assembly(),booster=[{kind:'booster',cards:9}];
 scene.build(booster,.20,16/9,false);
 assert.equal(scene.ns,4);
 scene.build(booster,.75,16/9,false);
 assert.equal(scene.ns,2);
});
test('model preparation and playback leave the extraction RNG untouched',()=>{
 const random=Math.random;
 try{
  Math.random=()=>{throw Error('unexpected pull')};
  const plan=planOpening([row('Legend of Blue Eyes White Dragon',24,9)]);
  const scene=new Assembly();
  for(const w of plan.waves)scene.build(w.lanes.map(l=>({kind:l.spec.kind,cards:l.last-l.first})),.53,1.77,0);
 }finally{Math.random=random;}
});
test('opening controls have five localized labels and packaging is independent of collation',()=>{
 const ui=require('../frontend/src/i18n/ui.json');
 for(const k of ['Salta','Prodotto','Pagina','Bustina','Prodotti selezionati','Apri'])
  for(const lang of ['en','it','fr','de','pt'])assert.ok(ui[k][lang]);
 const path='frontend/src/opening/';
 for(const file of fs.readdirSync(path).filter(s=>/\.(?:mjs|jsx|js)$/.test(s))){
  assert.doesNotMatch(fs.readFileSync(path+file,'utf8'),/samplePack|resolvePackModel|Math\.random\(|getContext\(['"]webgl/);
 }
});
test('different formats with the same name retain their own factory case sizes',()=>{
 const name='Legend of Blue Eyes White Dragon';
 assert.equal(packageFor(product(name)).perBox,24);
 assert.equal(packageFor(product(name+' · OCG',{format:'OCG'})).perBox,30);
 assert.equal(packageFor(product(name+' · MD',{format:'MD'})).perBox,0);
});
test('preview shell and desktop data are isolated from the stable installation',()=>{
 const installer=fs.readFileSync('scripts/windows.nsi','utf8');
 assert.match(installer,/!define BRAND "Veylpack Preview"/);
 assert.doesNotMatch(installer,/\$LOCALAPPDATA\\Veylpack"|\\Veylpack\.lnk"/);
 assert.match(fs.readFileSync('main.js','utf8'),/veylpackChannel==='preview'/);
});
