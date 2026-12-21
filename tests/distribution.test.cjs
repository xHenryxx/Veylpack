const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto');
const {verify,hash,compare,download,delta,allowed,validate}=require('../desktop/distribution.cjs');
const url='https://github.com/xHenryxx/Veylpack/releases/download/v3.1.0/';
function pack(records){
 const blob=Buffer.from(records.join(''));
 const sha256=hash(blob),file='catalog-0-'+sha256.slice(0,16)+'.vpk';
 let offset=0;
 const p={id:'catalog',file,url:url+file,size:blob.length,sha256,records:records.map((s,i)=>{
  const pos=offset;offset+=s.length;return ['row/'+i,pos,s.length,s.length,hash(s),0];
 })};
 return {blob,p};
}
test('verify the signed channel and reject changed, cross-channel and pre-release metadata',()=>{
 const keys=crypto.generateKeyPairSync('ed25519');
 const data=Buffer.from(JSON.stringify({application:'Veylpack',channel:'release',version:'3.1.0',schema:1}));
 const sig=crypto.sign(null,data,keys.privateKey).toString('base64');
 assert.equal(verify(data,sig,'release',keys.publicKey).version,'3.1.0');
 assert.throws(()=>verify(data,sig,'offline',keys.publicKey));
 assert.throws(()=>verify(data,sig));
 data[15]^=1;assert.throws(()=>verify(data,sig,'release',keys.publicKey));
 assert.ok(compare('3.10.0','3.9.9')>0);
 assert.ok(compare('3.0.0','3.1.0')<0);
 assert.throws(()=>compare('3.1.0-rc','3.0.0'));
 const {p}=pack(['abc']);
 assert.throws(()=>allowed({...p,url:'https://example.com/'+p.file}));
 assert.throws(()=>validate({...p,records:[['../session.json',0,3]]}));
});
test('incremental transfer replaces only one record even when all later offsets change',async()=>{
 const old=pack(['aaa','old','ccc','ddd']),next=pack(['aaa','new-text','ccc']);
 const calls=[];
 const got=await delta(next.p,old.p,old.blob,async(url,o)=>{
  calls.push(o.headers.Range);
  return new Response('new-text',{status:206,headers:{'Content-Range':'bytes 3-10/14'}});
 });
 assert.deepEqual(got,next.blob);assert.deepEqual(calls,['bytes=3-10']);
 await assert.rejects(delta(next.p,old.p,old.blob,async()=>new Response('bad-text',{status:206,headers:{'Content-Range':'bytes 3-10/14'}})));
});
test('truncated download resumes, verifies, cleans up and skips existing bytes',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'vp-download-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const {p}=pack(['abcdef']);
 const get=(s,f)=>download(root,p,()=>{},f||(()=>new Response(s)));
 await assert.rejects(get('abc'));
 const target=await get(null,async(_,options)=>{
  assert.equal(options.headers.Range,'bytes=3-');
  return new Response('def',{status:206,headers:{'Content-Range':'bytes 3-5/6'}});
 });
 assert.equal(await fs.readFile(target,'utf8'),'abcdef');
 assert.deepEqual(await fs.readdir(root),[p.file]);
 await get(null,()=>assert.fail('duplicate transfer'));
 await fs.writeFile(target,'badbad');await assert.rejects(get('abcdefg'));
 assert.equal(await fs.readFile(target,'utf8'),'badbad');
});
test('each simulated draw is a real local print, including incomplete regional pools',async()=>{
 const {resolvePackModel,samplePack}=await import('../frontend/src/packCollation.mjs');
 for(const [market,mdType,labels,count] of [
  ['MD','Selection',['MD N','MD R','MD SR','MD UR'],8],
  ['MD','Secret',['MD N','MD R','MD SR','MD UR'],4],
  ['MD','Selection',['MD SR'],8],
  ['OCG',null,['Common','Rare','Super Rare','Ultra Rare','Ultimate Rare','Secret Rare'],5],
  ['TCG',null,['Green Rare'],1]
 ]){
  const groups=labels.map((r,i)=>[r,[{id:i,printFinish:r}]]);
  const m=resolvePackModel(groups,{market,mdType,catalogOnly:true});
  if(market==='MD'&&labels.length===4){
   assert.equal(m.source,'documented_md');
   assert.equal(m.slots[0].probabilities['MD UR'],.025);
   assert.equal(m.slots[1].probabilities['MD N'],undefined);
  }
  for(const s of m.slots)assert.ok(Math.abs(Object.values(s.probabilities).reduce((a,b)=>a+b)-1)<1e-8);
  for(const r of labels)assert.ok(m.slots.some(s=>s.probabilities[r]>0));
  for(let i=0;i<100;i++){
   const drawn=samplePack(groups,m,()=>i/100);
   assert.equal(drawn.length,count);
   for(const c of drawn)assert.equal(c.pulledRarity,labels[c.id]);
  }
 }
});
test('public media are available without relying on a profile or installed typefaces',async()=>{
 const base='public-media/';
 const glyphs=require('../public-media/card-glyphs.json');
 assert.deepEqual(Object.keys(glyphs).sort(),['ATTRIBUTE','EFFECT','FLAVOURTEXT','KIND','NAME']);
 for(const [role,face] of Object.entries(glyphs))for(const c of role==='ATTRIBUTE'?'WASSER':'àßçÉ?')assert.ok(face.g[c][1]);
 const entries=require('fflate').unzipSync(await fs.readFile('build-cache/library/graphics.zip'));
 assert.equal(Object.keys(entries).length,197);
 for(const [dir,count] of [['limits/',101],['attributes/',36],['icons/',57]])
  assert.equal(Object.keys(entries).filter(name=>name.startsWith(dir)).length,count);
 for(const [file,b] of Object.entries(entries)){
  assert.ok((await fs.readFile(base+file)).equals(b),file);
  if(file.endsWith('.json'))continue;
  const meta=await require('sharp')(base+file).metadata();
  assert.ok(meta.width>0&&meta.height>0);
  if(file==='marks.png')assert.deepEqual([meta.width,meta.height,meta.hasAlpha],[2048,2048,true]);
  if(file==='back.webp')assert.deepEqual([meta.width,meta.height],[1650,2410]);
 }
});
const {checkManifest,pictureQueue,readRange}=require('../desktop/library.cjs');
test('the signed library binds every public part to its own address, size and digest',async()=>{
 const raw=require('node:zlib').gunzipSync(await fs.readFile('build-cache/library/library.json.gz'));
 const pin=require('../desktop/content.json');
 const m=checkManifest(raw);
 for(const lang of ['en','it','fr','pt','de'])assert.ok(m.packages.find(p=>p.id==='lang-'+lang).records.length>10000);
 assert.throws(()=>checkManifest(raw,{...pin,files:pin.files.slice(1)}));
 assert.throws(()=>allowed({...pin.manifest,url:pin.manifest.url.replace('xHenryxx','untrusted')}));
 raw[50]^=1;
 assert.throws(()=>checkManifest(raw),/Signature/);
});
test('a resumed image part uses only the changed image range and keeps other files',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'vp-images-')),dir=path.join(root,'parts');
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const {p,blob}=pack(['abc','xyz','1234']);
 p.id='card-images';p.file=p.file.replace('catalog',p.id);p.url=url.replace('v3.1.0','library-3.2.0')+p.file;
 p.records.forEach((r,i)=>{r[0]='cards/'+i+'.jpg';});
 await fs.mkdir(dir);await fs.writeFile(path.join(dir,p.file),blob);
 const done=new Set(),images={},calls=[];
 const install=()=>pictureQueue(root,dir,[p],()=>{},done,async()=>{},images).finish();
 await install();
 assert.equal(done.size,1);
 const first=images['cards/0.jpg'];
 await fs.unlink(path.join(root,p.records[1][0]));
 t.mock.method(global,'fetch',async(address,opts)=>{
  calls.push(opts.headers.Range);
  const response=new Response('xyz',{status:206,headers:{'Content-Range':'bytes 3-5/10'}});
  Object.defineProperty(response,'url',{value:address});
  return response;
 });
 await install();await install();
 assert.deepEqual(calls,['bytes=3-5']);
 assert.equal(images['cards/0.jpg'],first);
 assert.equal(await fs.readFile(path.join(root,'cards/1.jpg'),'utf8'),'xyz');
 await assert.rejects(readRange(p,p.records[1],p.records[1],async()=>new Response('xyz')),/range/);
});
test('provider WebP and PNG product files with a .jpg suffix do not trigger duplicate transfers',async()=>{
 const {validPicture}=require('../desktop/cache');
 for(const fmt of ['jpeg','webp','png']){
  const b=await require('sharp')({create:{width:160,height:160,channels:3,background:'#fa7574'}})[fmt]().toBuffer();
  assert.ok(validPicture(b));assert.equal(validPicture(b.subarray(0,b.length-4)),false);
 }
});
test('supplemental translations use print identity, protect existing text and fix English pendulum fields',()=>{
 const {complete}=require('../scripts/translations.cjs');
 const card={id:99,name:'A',type:'Pendulum Monster',pend_desc:'English',misc_info:[{konami_id:34}]};
 const c={externalIDs:{dbID:34},text:{en:{name:'A'},it:{name:'B',effect:'Testo',pendulumEffect:'Effetto'}}};
 const db={byId:new Map([[99,c]]),byKonami:new Map([[34,c]])};
 const use=(old={})=>complete([card],old,db,'it').rows[99];
 assert.equal(use().pend_desc,'Effetto');
 assert.equal(use({99:{name:'B',desc:'ok',monster_desc:'ok',pend_desc:'English'}}).monster_desc,'ok');
 assert.equal(use({99:{name:'B',desc:'ok',pend_desc:'Conserva'}}).pend_desc,'Conserva');
 c.externalIDs.dbID=74;assert.equal(use(),undefined);
});
test('Windows upgrades reuse matching blocks after an insertion and reject corrupt changes',async t=>{
 const {blocks,upgrade}=require('../desktop/installer.cjs');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'vp-upgrade-')),base=path.join(root,'setup.base');
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const previous=Buffer.alloc(7*1024*1024);
 for(let i=0;i<previous.length;i+=4)previous.writeUInt32LE(Math.imul(i+1,2654435761)>>>0,i);
 const next=Buffer.concat([previous.subarray(0,200000),Buffer.from('change'),previous.subarray(200000)]);
 const file='Veylpack_Setup.exe';
 const item={file,url:url+file,size:next.length,sha256:hash(next),blocks:blocks(next)};
 await fs.writeFile(base,previous);
 let transferred=0,bad=true;
 async function get(_,opts){
  const [,a,b]=opts.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
  const bytes=Buffer.from(next.subarray(a,b+1));transferred+=bytes.length;
  if(bad)bytes[0]^=1;
  return new Response(bytes,{status:206,headers:{'Content-Range':'bytes '+a+'-'+b+'/'+next.length}});
 }
 await assert.rejects(upgrade(root,item,base,()=>{},get),/verification/);
 await assert.rejects(fs.access(path.join(root,file)));
 bad=false;transferred=0;
 const installed=await upgrade(root,item,base,()=>{},get);
 assert.ok(transferred>0&&transferred<next.length);
 assert.ok(next.equals(await fs.readFile(installed)));
 assert.ok(previous.equals(await fs.readFile(base)));
 await upgrade(root,item,base,()=>{},()=>assert.fail('duplicate download'));
});
