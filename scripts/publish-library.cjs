// Check the local signature before upload and every GitHub digest before
// exposing this non-latest data tag to the installer and the Windows runner.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {allowed,hash}=require('../desktop/distribution.cjs');
const repo='xHenryxx/Veylpack',pin=require('../desktop/content.json');
const tag='library-'+pin.version;
const base='https://github.com/'+repo+'/releases/download/'+tag+'/';
const gh=(...args)=>execFileSync(process.env.GH_BIN||'gh',args,{encoding:'utf8',maxBuffer:16777216,stdio:['ignore','pipe','inherit']}).trim();
const list=()=>JSON.parse(gh('api','repos/'+repo+'/releases?per_page=100')).find(r=>r.tag_name===tag);
const release=(...args)=>gh('release',...args,'--repo',repo);
const entries=[pin.manifest,...pin.files].filter(f=>f.url===base+f.file);
const dest=name=>path.resolve('build-cache/library',name);
if(gh('api','user','--jq','.login')!=='xHenryxx')throw Error('Incorrect user');
execFileSync(process.execPath,['scripts/library.cjs','verify'],{stdio:'inherit'});
for(const item of entries){
 allowed(item);
 if(hash(fs.readFileSync(dest(item.file)))!==item.sha256)throw Error('Wrong digest');
}
let draft=list();
if(!draft){
 const notes=[
 'Versioned resources for Veylpack. The Windows application selects these files automatically. Download the installer from the latest stable application release.',
 'Card data, images and translations from [YGOPRODeck](https://ygoprodeck.com/api-guide/). Regional records from [YGOJSON](https://github.com/iconmaster5326/YGOJSON). Packaging references and artwork from [Yugipedia](https://yugipedia.com/) and the respective contributors.',
 'Original Veylpack application artwork includes user-supplied assets, prepared Matrix and ITC Stone Serif glyphs and foil masks. All game, illustration, font and brand rights remain with their owners, including Konami, Studio Dice, Shueisha and TV Tokyo. These resources are separate from the GPL-3.0-only code. Independent fan project.'
 ].join('\n\n');
 release('create',tag,'--target',gh('api','repos/'+repo+'/commits/main','--jq','.sha'),'--prerelease','--draft','--title','Veylpack resources '+pin.version,'--notes',notes);
 for(let n=0;n<6&&!draft;n++){
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1800);
  draft=list();
 }
}
function verifyAssets(r,all){
 if(!r?.prerelease||r.assets.some(a=>!entries.some(e=>a.name===e.file&&a.size===e.size&&a.digest==='sha256:'+e.sha256&&a.state==='uploaded')))throw Error('Unverified release assets');
 if(all&&r.assets.length!==entries.length)throw Error('Incomplete library');
}
verifyAssets(draft,false);
const add=entries.filter(e=>!draft.assets.some(a=>a.name===e.file));
if(!draft.draft&&add.length)throw Error('Refusing to edit a published tag');
for(let i=0;i<add.length;i+=6){
 let batch=add.slice(i,i+6);
 for(let attempt=0;batch.length;attempt++){
  try{release('upload',tag,...batch.map(e=>dest(e.file)));break;}
  catch(e){
   if(attempt>=4)throw e;
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5000*(attempt+1));
   const remote=list();
   verifyAssets(remote,false);
   batch=batch.filter(e=>!remote.assets.some(a=>a.name===e.file));
  }
 }
 console.log(new Date().toISOString(),Math.min(i+6,add.length),'of',add.length);
}
for(let n=0;n<6;n++){
 const remote=list();
 if(n===5||remote?.assets.length===entries.length){verifyAssets(remote,true);break;}
 Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1800);
}
if(draft.draft)release('edit',tag,'--draft=false','--prerelease','--latest=false');
console.log('Verified',entries.length,'public files',list().html_url);
