// Public inputs only. No Windows profile, session, kit, user decks or Chromium data.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {DataCache,atomicWrite}=require('../desktop/cache');
const {LanguageStore}=require('../desktop/localization/store.cjs');
const {hash}=require('../desktop/distribution.cjs');
const editions=require('../desktop/editions.cjs'),covers=require('../desktop/covers.cjs');
const root=path.resolve('build-cache/provider');
const cache=new DataCache(root,root);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function acquire(){
 await fs.mkdir(root,{recursive:true});
 const db=new LanguageStore(root);
 await db.init();
 const aggregate=await fs.readFile('build-cache/public-ygojson.zip');
 const archive={hash:hash(aggregate),schema:4,sets:editions.compile(aggregate)};
 await atomicWrite(path.join(root,'editions.json'),JSON.stringify(archive));
 const index=covers.register(archive.sets,{});
 const coverJob=covers.sync(root,index,()=>{});
 const version=await cache.request('https://db.ygoprodeck.com/api/v7/checkDBVer.php');
 const sets=await cache.request('https://db.ygoprodeck.com/api/v7/cardsets.php');
 const list=await cache.request('https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes');
 if(!Array.isArray(sets)||sets.length<800||!Array.isArray(list.data)||list.data.length<13000)throw Error('Incomplete snapshot');
 const safe=s=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,180);
 await atomicWrite(path.join(root,'cards.json'),JSON.stringify({data:list.data}));
 await atomicWrite(path.join(root,'products.json'),JSON.stringify(sets.map(p=>({...p,image:'/data/products/'+safe(p.set_code)+'.jpg'}))));
 await atomicWrite(path.join(root,'manifest.json'),JSON.stringify({schema:3,version,setsHash:hash(JSON.stringify(sets))}));
 console.log('English',list.data.length,'sets',sets.length,'regional',archive.sets.length);
 const pictures=new Map();
 for(const p of sets)if(p.set_image&&p.set_code)pictures.set('products/'+safe(p.set_code)+'.jpg',p.set_image);
 for(const c of list.data)for(const i of c.card_images||[])pictures.set('cards/'+i.id+'.jpg',i.image_url);
 async function picturesJob(){
  let missing=0,added=0;
  for(const [name,url] of pictures){
   if(!/^(?:cards\/\d+|products\/[\w.-]+)\.jpg$/.test(name))continue;
   const dest=path.join(root,name);
   if(await fs.stat(dest).catch(()=>null))continue;
   try{await atomicWrite(dest,await cache.request(url,true));added++}catch{missing++}
   await wait(400);
  }
  console.log({missing,added});
 }
 const images=picturesJob();
 for(const code of ['it','fr','de','pt']){
  await db.install(code,{refresh:true});
  console.log(code,db.packs.get(code)?.meta.records);
 }
 await Promise.all([coverJob,images]);
 console.log('Cover files',(await fs.readdir(path.join(root,'covers'))).length);
}
acquire().catch(error=>{console.error(error.message);process.exitCode=1;});
