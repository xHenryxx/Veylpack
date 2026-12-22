// Standalone signed content release. Inputs come only from the public provider cache.
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const {execFileSync}=require('node:child_process');
const version=process.argv[3]||require('../package.json').version;
const {indexCards,complete}=require('./translations.cjs');
const {hash,validate,verify,unpack,allowed,compare}=require('../desktop/distribution.cjs');
const root='build-cache/provider',dir='build-cache/library',lock='desktop/content.json';
const read=file=>fs.readFileSync(path.join(root,file));
const json=file=>JSON.parse(read(file));
const here=file=>path.resolve(dir,file);
const {packages,build,key}=require('./records.cjs').writer(dir,true);
const tag='library-'+version;
const base='https://github.com/xHenryxx/Veylpack/releases/download/'+tag+'/';
function describe(file){
 const bytes=fs.readFileSync(here(file));
 return {file,url:base+file,size:bytes.length,sha256:hash(bytes)};
}
function split(id,names,shards,first=0){
 const buckets=Array.from({length:shards},()=>[]);
 for(const name of names){
  if(!/^(?:cards\/\d+\.jpg|products\/[\w.-]+\.jpg|covers\/[a-f0-9]{20}\.webp)$/.test(name))throw Error('Non-catalog input');
  if(fs.existsSync(path.join(root,name)))buckets[parseInt(hash(name).slice(0,8),16)%shards].push(name);
 }
 for(const [i,names] of buckets.entries()){
  build(id,['catalog'],add=>{
   for(const name of names.sort()){
    const data=read(name);
    const jpeg=data[0]===255&&data[1]===216;
    const webp=data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
    const png=data.toString('hex',0,8)==='89504e470d0a1a0a';
    if(data.length<100||!(jpeg||webp||png))throw Error('Unexpected image '+name);
    add(name,data);
   }
  },first+i*100);
 }
}
function create(){
 const cards=json('cards.json').data,products=json('products.json'),db=json('editions.json');
 const previous=fs.existsSync(lock)?JSON.parse(fs.readFileSync(lock)):null;
 if(previous&&compare(previous.version,version)>=0)throw Error('Choose a new library version');
 const aggregate=fs.readFileSync('build-cache/public-ygojson.zip');
 if(hash(aggregate)!==db.hash)throw Error('Different print and translation snapshots');
 // Rebuild the checklist even for an unchanged upstream snapshot. Older
 // provider caches omitted quantities and repeated overlapping contents.
 db.sets=require('../desktop/editions.cjs').compile(aggregate);
 const report=require('../frontend/src/printings.mjs').normalizeCatalog(cards,db.sets);
 console.log('Reconciled checklists',report);
 require('./verify-catalog.cjs')(cards,products,db.sets);
 // Keep changed records contiguous so even 4.0 clients make one range
 // request per metadata file. Preserve the prior order on a no-op rebuild.
 const last=here('library.json');
 const bytes=fs.existsSync(last)&&fs.readFileSync(last);
 const prior=bytes&&previous&&hash(z.gzipSync(bytes))===previous.manifest.sha256?JSON.parse(bytes).packages:[];
 const order=(id,rows,getKey)=>{
  const old=prior.find(p=>p.id===id);
  if(!old)return;
  const index=new Map(old.records.map(([name,,,,sha],i)=>[name,{sha,i}]));
  const ranks=new Map(rows.map(row=>{
   const prev=index.get(getKey(row));
   return [row,prev?.sha===hash(JSON.stringify(row))?prev.i:Infinity];
  }));
  rows.sort((a,b)=>ranks.get(a)-ranks.get(b));
 };
 order('catalog',db.sets,s=>'row/sets/'+key([s.format,s.name,s.region,s.pid,s.date].join('\0')));
 order('lang-en',cards,c=>'row/cards/'+c.id);
 const translations=indexCards(aggregate);
 build('catalog',[],add=>{
  for(const p of products)add('row/products/'+key(p.set_name),p);
  for(const s of db.sets)add('row/sets/'+key([s.format,s.name,s.region,s.pid,s.date].join('\0')),s);
  add('editions-meta.json',{schema:4,hash:hash(JSON.stringify(db.sets)),sourceHash:db.hash});
  const {schema,version,setsHash}=json('manifest.json');
  add('manifest.json',{schema,version,setsHash});
 });
 // English records retain all language-independent IDs, gallery and printing data.
 build('lang-en',['catalog'],add=>{
  for(const c of cards)add('row/cards/'+c.id,c);
 });
 for(const lang of ['it','fr','de','pt']){
  const prefix='languages/'+lang+'/';
  const meta=json(prefix+'manifest.json');
  if(!/^cards-[a-f0-9]{20}\.json$/.test(meta.cardsFile))throw Error('Invalid language file');
  const bytes=read(prefix+meta.cardsFile);
  if(hash(bytes)!==meta.hash)throw Error('Incorrect language digest');
  const {rows,added,corrected}=complete(cards,JSON.parse(bytes),translations,lang);
  console.log(lang,{added,corrected});
  build('lang-'+lang,['lang-en'],add=>{
   for(const [id,{name,desc,monster_desc,pend_desc}] of Object.entries(rows)){
    add('row/'+lang+'/'+id,{name,desc,monster_desc,pend_desc});
   }
  });
 }
 const covers=require('../desktop/covers.cjs').register(db.sets,{});
 const images=new Set([...Object.values(covers).map(id=>'covers/'+id+'.webp'),
    ...products.map(s=>s.image?.replace(/^\/data\//,'')).filter(x=>/^products\/[\w.-]+\.jpg$/.test(x))]);
 // Keep the entire small TCG cover set in its own bootstrap archive.
 split('product-images',[...images].filter(k=>k.startsWith('products/')),1);
 split('product-images',[...images].filter(k=>k.startsWith('covers/')),8,100);
 // Compile against this exact snapshot, never a maintainer's playing profile.
 fs.writeFileSync(here('library.json'),JSON.stringify({packages}));
 execFileSync(process.execPath,['--no-warnings','scripts/compile.cjs'],{stdio:'inherit'});
 const {result,counts,missing}=JSON.parse(fs.readFileSync('build-cache/prints/index.json'));
 console.log('Prepared prints',counts,'unverified layouts',Object.keys(missing).length);
 if(counts.en!==new Set(cards.flatMap(c=>c.card_images.map(i=>i.id))).size)throw Error('Missing artwork');
 for(const code of ['en','it','fr','de','pt']){
  const id='faces-'+code;
  const buckets=Array.from({length:code==='en'?72:32},()=>[]);
  for(const [art,files] of Object.entries(result)){
   if(!files[code])continue;
   if(!/^\d+$/.test(art)||!/^[a-f0-9]{64}$/.test(files[code]))throw Error('Invalid print');
   buckets[Number(art)%buckets.length].push(art);
  }
  buckets.forEach((bucket,i)=>build(id,code==='en'?['lang-en']:['lang-'+code,'faces-en'],add=>{
   for(const art of bucket.sort()){
    const data=fs.readFileSync('build-cache/prints/'+result[art][code]+'.bin');
    add('prints/'+code+'/'+art+'.print',data);
   }
  },i*100));
 }
 const reuse=p=>{
  const existing=previous?.files.find(old=>old.sha256===p.sha256&&old.file===p.file);
  p.url=existing?.url||base+p.file;
  allowed(p);
  return p;
 };
 const graphics=reuse(describe('graphics.zip'));
 packages.forEach(reuse);
 const manifest={schema:1,application:'Veylpack',channel:'library',version,graphics,packages};
 const raw=Buffer.from(JSON.stringify(manifest));
 fs.writeFileSync(here('library.json'),raw);
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.resolve('scripts/sign.ps1'),'Sign',here('library.json')],{stdio:'inherit'});
 const sig=fs.readFileSync(here('library.json.sig'),'ascii');
 verify(raw,sig,'library');
 fs.writeFileSync(here('library.json.gz'),z.gzipSync(raw));
 const files=packages.map(({file,url,size,sha256})=>({file,url,size,sha256}));
 const pin={version,manifest:describe('library.json.gz'),signature:sig,files:[graphics,...files]};
 inspect(pin);
 fs.writeFileSync(lock,JSON.stringify(pin,null,2)+'\n');
}
function inspect(pin){
 const zipped=fs.readFileSync(here(pin.manifest.file));
 if(hash(zipped)!==pin.manifest.sha256)throw Error('Invalid manifest digest');
 const m=verify(z.gunzipSync(zipped),pin.signature,'library');
 if(m.version!==pin.version)throw Error('Version mismatch');
 const counts={};
 for(const p of [m.graphics,...m.packages]){
  allowed(p);
  const bytes=fs.readFileSync(here(p.file));
  if(hash(bytes)!==p.sha256||bytes.length!==p.size)throw Error('Invalid data '+p.file);
  if(p===m.graphics)continue;
  validate(p);
  for(const record of p.records){
   const b=unpack(record,bytes);
   if(p.id.endsWith('-images'))continue;
   if(p.id.startsWith('faces-')){
    const face=require('../desktop/print.cjs').split(b);
    if(!/^prints\/(?:en|it|fr|de|pt)\/\d+\.print$/.test(record[0])||!record[0].startsWith('prints/'+p.id.slice(6)+'/')||
       face.top.readUInt16BE()!==0xffd8||face.bottom.readUInt16BE(face.bottom.length-2)!==0xffd9||
       (p.id==='faces-en')!==Boolean(face.art.length&&face.field.length)||
       z.inflateRawSync(face.ink,{maxOutputLength:43400}).length!==43400)throw Error('Invalid print '+record[0]);
    continue;
   }
   if(/(?:[a-z]:[\\\/]+Users[\\\/]|file:\/\/|github_pat_|ghp_[A-Za-z0-9]{36}|BEGIN PRIVATE KEY)/i.test(b.toString()))throw Error('Unexpected input '+record[0]);
   JSON.parse(b);
  }
  counts[p.id]=(counts[p.id]||0)+p.records.length;
 }
 for(const k of ['catalog','lang-en','lang-it','lang-fr','lang-de','lang-pt','product-images','faces-en','faces-it','faces-fr','faces-de','faces-pt']){
  if(!(counts[k]>=(k==='catalog'||k==='product-images'?2000:10000)))throw Error('Incomplete '+k);
 }
 console.log('Verified',counts);
}
if(process.argv[2]==='create')create();
else inspect(JSON.parse(fs.readFileSync(lock)));
