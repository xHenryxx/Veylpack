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
