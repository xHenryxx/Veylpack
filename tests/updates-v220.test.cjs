const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {DataCache,atomicWrite}=require('../desktop/cache');
const {LanguageStore}=require('../desktop/localization/store.cjs');
const {RenderQueue}=require('../desktop/localization/render-queue.cjs');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'vp220-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root}
test('two immediate launches check cards and products twice but reuse the same database',async t=>{
 const root=await fixture(t);let sets=0,versions=0,cards=0;
 for(let i=0;i<2;i++){
  const db=new DataCache(root,root);db.request=async url=>{
   if(url.includes('cardsets')){sets++;return [{set_name:'Pack',set_code:'X'}]}
   if(url.includes('cardinfo')){cards++;return {data:[{id:1}]}}
   versions++;return {version:10};
  };assert.equal((await db.update(false,true)).phase,'complete');
 }assert.deepEqual([versions,sets,cards],[2,2,1]);
});
test('saved face index skips completed images and repairs only the missing artwork',async t=>{
 const root=await fixture(t),cards=new Map([[1,{id:1,card_images:[{id:1},{id:2}]}]]),pack={meta:{hash:'abc'},cards:{1:{name:'A',desc:'B'}}};
 const calls=[];async function run(){const queue=new RenderQueue(root,()=>null);queue.request=async(c,card,tr,p,id)=>{calls.push(id);const file=path.join(root,'languages/it/images/1-'+id+'-0123456789abcdef0123.webp');await atomicWrite(file,'cached');return file};await queue.schedule('it',pack,cards);queue.close()}
 await run();await run();assert.deepEqual(calls,[1,2]);await fs.unlink(path.join(root,'languages/it/images/1-2-0123456789abcdef0123.webp'));await run();assert.deepEqual(calls,[1,2,2]);
});
test('removing the active pack returns to English and preserves other languages',async t=>{
 const root=await fixture(t),s=new LanguageStore(root),q=new RenderQueue(root,()=>null);
 for(const code of ['it','fr']){s.packs.set(code,{meta:{hash:code},cards:{}});await atomicWrite(path.join(root,'languages',code,'images/test.webp'),'face')}
 s.state.active='it';await assert.rejects(s.remove('en',q));await assert.rejects(s.remove('..',q));await s.remove('it',q);assert.equal(s.state.active,'en');assert.equal(s.packs.has('it'),false);assert.equal(await fs.readFile(path.join(root,'languages/fr/images/test.webp'),'utf8'),'face');await assert.rejects(fs.stat(path.join(root,'languages/it')));q.close();
});

test('three missing product covers do not block later cards or trigger repeated downloads',async t=>{
 const root=await fixture(t),db=new DataCache(root,root);
 const url='https://images.ygoprodeck.com/images/';
 const jpg=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(120),Buffer.from([255,217])]);
 const calls=[];
 t.mock.method(global,'fetch',async input=>{
   const name=String(input);calls.push(name);
   if(name.includes('checkDBVer'))return Response.json({version:1});
   if(name.includes('cardsets'))return Response.json(['A','B','C'].map(set_code=>({set_code,set_name:set_code,set_image:url+set_code+'.jpg'})));
   if(name.includes('cardinfo'))return Response.json({data:[{id:7,card_images:[{id:7,image_url:url+'cards/7.jpg'}]}]});
   if(name.includes('cards/7.jpg'))return new Response(jpg);
   return new Response(null,{status:name.endsWith('C.jpg')?410:404});
 });
 const result=await db.update(false,true);
 assert.equal(result.phase,'partial');
 assert.equal(result.failures,3);
 assert.deepEqual(await fs.readFile(path.join(root,'cards/7.jpg')),jpg);
 assert.equal(calls.filter(s=>s.endsWith('.jpg')).length,4);
});

test('changing active language cancels pending, queued and stale file lookups',async t=>{
 const root=await fixture(t),hold=Promise.withResolvers(),entered=Promise.withResolvers();
 const q=new RenderQueue(root,async id=>{entered.resolve();await hold.promise;return path.join(root,id+'.jpg');});
 await atomicWrite(path.join(root,'1.jpg'),'image');
 q.select('it');
 const first=q.request('it',{id:1},{name:'Uno'});
 await entered.promise;
 q.select('fr');hold.resolve();
 assert.equal(await first,null);
 assert.equal(await q.request('it',{id:2},{name:'Due'},true),null);
 assert.equal(q.queue.length+q.active,0);
 assert.equal(q.urgent.size,0);
 q.close();
});
test('a visible request overtakes background work even during its file lookup',async t=>{
 const root=await fixture(t),q=new RenderQueue(root,async id=>path.join(root,id+'.jpg'));
 for(const id of [1,2])await atomicWrite(path.join(root,id+'.jpg'),'image');
 q.select('pt');q.limit=0;
 const a=q.request('pt',{id:1},{name:'A'});
 const b=q.request('pt',{id:2},{name:'B'});
 for(let i=0;i<100&&q.queue.length!==2;i++)await new Promise(r=>setTimeout(r,5));
 assert.equal(q.queue.length,2);
 const id=q.queue[1].card.id,translation=q.queue[1].translation;
 assert.equal(q.request('pt',{id},translation,true),id===1?a:b);
 assert.equal(q.queue[0].card.id,id);
 q.select('en');
 assert.deepEqual(await Promise.all([a,b]),[null,null]);
 q.close();
});
test('a switch retires the old producer and missing artwork waits for the shared transfer',async t=>{
 const root=await fixture(t),q=new RenderQueue(root,()=>null);
 const cards=new Map([[1,{id:1}],[2,{id:2}]]),pack={cards:{1:{name:'A'},2:{name:'B'}},meta:{hash:'x'}};
 const transfer=Promise.withResolvers(),called=Promise.withResolvers(),calls=[];
 let online=false;
 q.request=async(code,card)=>{
  calls.push(code+card.id);
  if(code==='it'){called.resolve();await transfer.promise;}
  return online||card.id===2?'cached.webp':null;
 };
 const previous=q.schedule('it',pack,cards);
 await called.promise;
 const next=q.schedule('de',pack,cards,transfer.promise);
 for(let i=0;i<100&&calls.length<3;i++)await new Promise(r=>setTimeout(r,5));
 online=true;transfer.resolve();
 await Promise.all([previous,next]);
 assert.deepEqual(calls,['it1','de1','de2','de1']);
 assert.deepEqual([...q.background.keys()],['de']);
 assert.equal(q.background.get('de').completed,2);
 q.close();
});
test('title foil keeps dark and light strokes and rejects veins, noise and bevels',async()=>{
 const {titleBox,titleMask}=await import('../frontend/src/foil/masks.js');
 const [,,w,h]=titleBox;
 for(const light of [false,true]){
  const frame=new Uint8ClampedArray(w*h*4);
  function paint(x,y,r,g=r,b=r){frame.set(light?[255-r,255-g,255-b,255]:[r,g,b,255],4*(x+y*w));}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   paint(x,y,180,118,65);
   if(x>15&&x<20&&y>5&&y<56)paint(x,y,8);
   if(x>20&&x<25&&y>3&&y<8)paint(x,y,12);
   if(x>300&&x<340&&y>20&&y<25)paint(x,y,92,44,28);
   if(y===60)paint(x,y,32);
  }
  paint(280,24,10);
  const mask=titleMask(frame,light);
  assert.equal(mask[17+30*w],255);assert.equal(mask[22+6*w],255);
  assert.equal(mask.filter(Boolean).length,216);
 }
});

test('regional white and yellow strokes on a dark-title template stay separate from the plate',async()=>{
 const {titleBox,titleMask}=await import('../frontend/src/foil/masks.js');
 const {geometry}=await import('../frontend/src/foil/materials.js');
 assert.equal(geometry({type:'Skill Card'})[3],1);
 const [,,w,h]=titleBox;
 const pixels=new Uint8ClampedArray(w*h*4);
 for(const colour of [[249,249,249],[255,225,26]]){
  for(let i=0;i<w*h;i++){
   const x=i%w,y=Math.floor(i/w);
   pixels.set(x>=20&&x<32&&y>=10&&y<50?[...colour,255]:[172,99,67,255],4*i);
  }
  const mask=titleMask(pixels,false);
  assert.equal(mask.filter(Boolean).length,480);
 }
 // Large dark reverse patterns with no title must not be metallized.
 for(let i=0;i<w*h;i++)pixels.set(i%12<8?[5,4,0,255]:[171,87,18,255],4*i);
 assert.ok(!titleMask(pixels,false).some(Boolean));
});

test('a white Synchro frame cannot invert an otherwise dark title mask',async()=>{
 const {titleBox,titleMask}=await import('../frontend/src/foil/masks.js');
 const [,,w,h]=titleBox;
 const pixels=new Uint8ClampedArray(w*h*4).fill(245);
 for(let y=6;y<56;y++)for(let x=10;x<370;x+=10){
  for(let dx=0;dx<4;dx++)pixels.set([6,6,6,255],4*(y*w+x+dx));
 }
 const mask=titleMask(pixels,false);
 assert.equal(mask.filter(Boolean).length,7200);
 assert.equal(mask[20*w+12],255);
 assert.equal(mask[20*w+164],0);
});

test('disconnected illustration fragments on full-bleed scans never receive title foil',async()=>{
 const {titleBox,titleMask}=await import('../frontend/src/foil/masks.js');
 const [,,w,h]=titleBox;
 const pixels=new Uint8ClampedArray(w*h*4).fill(168);
 const stroke=(x,y,n)=>{for(let j=y;j<y+n;j++)for(let dx=0;dx<4;dx++)pixels.set([8,8,8,255],4*(j*w+x+dx));};
 stroke(18,10,42);
 stroke(360,11,45);
 assert.ok(!titleMask(pixels,false).some(Boolean));
 pixels.fill(168);
 stroke(18,1,29);
 stroke(40,33,36);
 assert.ok(!titleMask(pixels,false).some(Boolean));
});
