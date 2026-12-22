'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const z=require('node:zlib');
const {encode,readPrint,split}=require('../desktop/print.cjs');
const {PrintStore}=require('../desktop/print-store.cjs');
const {LanguageStore}=require('../desktop/localization/store.cjs');
const {readRange,selectPin}=require('../desktop/library.cjs');
const {hash}=require('../desktop/distribution.cjs');
const {retireGenerated}=require('../desktop/profile.cjs');
const pin=require('../desktop/content.json');
const stamp=z.deflateRawSync(Buffer.from([0,24,128,255]));
function face(top,art='',bottom='!'){
 return encode({top:Buffer.from(top),art:Buffer.from(art),bottom:Buffer.from(bottom),ink:stamp,field:Buffer.from(art?'detail':'')});
}
function pack(code,rows){
 const records=[];let offset=0;
 const parts=rows.map(([id,b])=>{
  records.push(['prints/'+code+'/'+id+'.print',offset,b.length,b.length,hash(b),false]);offset+=b.length;
  return b;
 });
 const data=Buffer.concat(parts),sha256=hash(data);
 const file='faces-'+code+'-0-'+sha256.slice(0,16)+'.vpk';
 const url='https://github.com/xHenryxx/Veylpack/releases/download/library-4.0.0/'+file;
 return {data,item:{id:'faces-'+code,file,size:data.length,records,sha256,url,depends:[]}};
}
const en=pack('en',[[1,face('English',' shared')],[2,face('Alt',' artwork')]]);
const it=pack('it',[[1,face('Italiano')]]);
const fr=pack('fr',[[1,face('Français')]]);
async function fixture(t,packs=[en,it,fr],old){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'veylpack-test-')),dir=path.join(root,'library');
 await fs.mkdir(dir);
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const requests=[],metadata=[];
 const get=async(url,{headers})=>{
  const {data}=packs.find(p=>p.item.url===url);
  requests.push([url,headers.Range]);
  if(!headers.Range)return new Response(data);
  const m=/bytes=(\d+)-(\d*)/.exec(headers.Range),start=+m[1],end=m[2]?+m[2]:data.length-1;
  return new Response(data.subarray(start,end+1),{status:206,headers:{'content-range':'bytes '+start+'-'+end+'/'+data.length}});
 };
 const open=()=>new PrintStore(dir,{packages:packs.map(p=>p.item)},old,readRange,async code=>metadata.push(code),get).init();
 return {root,dir,open,requests,metadata};
}
test('image and physical material share a single original artwork and the selected ink',()=>{
 const base=face('English',' ART ','effect'),local=face('Nome','','effetto');
 assert.equal(readPrint(base).toString(),'English ART effect');
 assert.equal(readPrint(base,local).toString(),'Nome ART effetto');
 const material=readPrint(base,local,true);
 assert.equal(material.field.toString(),'detail');
 assert.deepEqual([...material.ink],[0,24,128,255]);
 assert.throws(()=>split(local.subarray(0,17)),/Truncated/);
});
test('a visible image has priority, duplicate reads coalesce and later installations work offline',async t=>{
 const {open,requests,metadata}=await fixture(t);
 const store=await open();
 assert.equal(store.ready('it'),false);
 const first=await Promise.all([store.read(1,'en'),store.read(1,'it')]);
 assert.equal(first[0].toString(),'English shared!');
 assert.deepEqual(first[0],first[1]);
 assert.equal(requests.length,1);
 assert.equal(requests[0][1],'bytes=0-'+(en.item.records[0][2]-1));
 await store.install('en');
 assert.equal(store.ready('it'),false);
 assert.deepEqual(metadata,[]);
 await store.install('it');
 assert.deepEqual(metadata,['it']);
 assert.equal(requests.length,3);
 const offline=await open();
 offline.get=async()=>{throw Error('Network disabled');};
 assert.equal(offline.ready('it'),true);
 assert.equal((await offline.read(1,'it')).toString(),'Italiano shared!');
 assert.equal((await offline.read(2,'it')).toString(),'Alt artwork!');
 assert.equal(await offline.read('../x','en'),null);
 assert.equal(offline.ready('fr'),false);
 await offline.remove('it');
 assert.equal((await open()).ready('it'),false);
 assert.equal(offline.ready('en'),true);
 await assert.rejects(offline.remove('en'));
});
test('interrupted transfers resume at the byte boundary and a corrupt response cannot commit',async t=>{
 const {dir,open,requests}=await fixture(t);
 await fs.writeFile(path.join(dir,en.item.file+'.part'),en.data.subarray(0,11));
 const store=await open(),progress=[];
 assert.equal(store.bytes('en'),en.item.size-11);
 await store.install('en',v=>progress.push(v));
 assert.equal(requests[0][1],'bytes=11-');
 assert.equal(progress.at(-1).received,en.item.size-11);
 assert.equal(progress.at(-1).total,en.item.size-11);
 const controller=new AbortController();
 store.get=async()=>{controller.abort();return new Response(Buffer.alloc(it.item.size));};
 await assert.rejects(store.install('it',()=>{},controller.signal));
 assert.equal(store.ready('it'),false);
 await assert.rejects(fs.stat(path.join(dir,it.item.file)));
});
test('one corrected title fetches only that print and preserves the unchanged alternate artwork',async t=>{
 const updated=pack('en',[[1,face('Corrected',' shared')],[2,face('Alt',' artwork')]]);
 const {dir,open,requests}=await fixture(t,[updated],{packages:[en.item]});
 await fs.writeFile(path.join(dir,en.item.file),en.data);
 const store=await open();
 await store.install('en');
 assert.deepEqual(requests,[[updated.item.url,'bytes=0-'+(updated.item.records[0][2]-1)]]);
 assert.equal((await store.read(2,'en')).toString(),'Alt artwork!');
 assert.deepEqual(await fs.readFile(path.join(dir,updated.item.file)),updated.data);
});
test('pre-4.0 dictionaries alone never mark languages installed and only the active language migrates',async t=>{
 const {open,root}=await fixture(t);
 const store=await open();
 for(const code of ['fr','it']){
  const dir=path.join(root,'languages',code);
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'cards.json'),'{}');
  await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify({cardsFile:'cards.json',hash:hash('{}')}));
 }
 await fs.writeFile(path.join(root,'languages','state.json'),JSON.stringify({active:'it',jobs:{}}));
 const language=new LanguageStore(root);
 language.prints=store;
 const status=await language.init();
 assert.equal(status.languages.some(l=>l.installed),false);
 const installed=[];
 language.install=async code=>installed.push(code);
 await language.resume();
 assert.deepEqual(installed,['en','it']);
});
test('completed download is activated offline after interruption before the selection was persisted',async t=>{
 const {root,open,requests}=await fixture(t);
 const store=await open();
 await store.install('en');
 await store.install('it');
 const dir=path.join(root,'languages','it');
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'cards.json'),'{}');
 await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify({cardsFile:'cards.json',hash:hash('{}'),pack:'translated'}));
 await fs.writeFile(path.join(root,'languages','state.json'),JSON.stringify({active:'en',requested:'it',jobs:{}}));
 const language=new LanguageStore(root);
 language.prints=await open();
 language.prints.dictionaries.set('it',{sha256:'translated',file:'lang-it.vpk'});
 await language.init();
 requests.length=0;
 await language.resume();
 assert.equal(language.status().active,'it');
 assert.equal(language.state.requested,undefined);
 assert.deepEqual(requests,[]);
});
test('retirement excludes personal and unported files and waits for a verified replacement',async t=>{
 const {open,root}=await fixture(t);
 const dir=path.join(root,'display-en-v2');
 await fs.mkdir(dir);
 for(const name of ['1.jpg-4-123.jpg','98.jpg-4-123.jpg','personal.jpg'])await fs.writeFile(path.join(dir,name),'old');
 const store=await open();
 await retireGenerated(root,store);
 assert.equal((await fs.readdir(dir)).length,3);
 await store.install('en');
 await retireGenerated(root,store);
 assert.deepEqual((await fs.readdir(dir)).sort(),['98.jpg-4-123.jpg','personal.jpg']);
});
test('catalog selection respects the signed floor and works offline',async t=>{
 const {root}=await fixture(t);
 assert.equal(await selectPin(root,Promise.resolve(null),1),pin);
 assert.equal(await selectPin(root,Promise.resolve({library:{version:'3.3.0'}}),1),pin);
 const newer={...pin,version:pin.version.replace(/\d+$/,n=>String(+n+1))};
 assert.equal(await selectPin(root,Promise.resolve({library:newer}),1),newer);
});
