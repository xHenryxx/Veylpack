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
 assert.equal(Object.keys(glyphs).length,4);
 for(const face of Object.values(glyphs))for(const c of 'àßçÉ?')assert.ok(face.g[c][1]);
 const images=(await fs.readdir(base,{recursive:true})).filter(f=>f.endsWith('.png'));
 assert.equal(images.length,94);
 for(const file of images){
  const meta=await require('sharp')(base+file).metadata();
  assert.ok(meta.hasAlpha);
 }
});
