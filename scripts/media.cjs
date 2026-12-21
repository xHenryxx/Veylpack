// Load the hash-pinned design archive for clean checkouts and CI. The installed
// runtime uses these files directly, independently of any migrated profile.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {unzipSync}=require('fflate');
const {download,hash}=require('../desktop/distribution.cjs');
const pin=require('../desktop/content.json');
async function build(){
 const folder=path.resolve('build-cache/library');
 const signed=await download(folder,pin.manifest);
 const raw=require('node:zlib').gunzipSync(await fs.readFile(signed),{maxOutputLength:32*1024*1024});
 const m=require('../desktop/library.cjs').checkManifest(raw,pin);
 // The small bootstrap is shipped as separate verified files next to the executable.
 // A clean install can browse the TCG catalog immediately, even before networking.
 const seed=path.resolve('build-cache/starter');
 await fs.mkdir(seed,{recursive:true});
 await fs.copyFile(signed,path.join(seed,pin.manifest.file));
 const starter=m.packages.filter(p=>!p.id.endsWith('-images')||p.file.startsWith('product-images-0-'));
 for(const p of starter){
  const file=await download(folder,p);
  await fs.copyFile(file,path.join(seed,p.id+'.vpk'));
 }
 const asset=pin.files.find(f=>f.file==='graphics.zip');
 const archive=await download(folder,asset);
 const bytes=await fs.readFile(archive);
 if(hash(bytes)!==asset.sha256)throw Error('Incorrect graphics bundle');
 const entries=unzipSync(bytes);
 if(Object.keys(entries).length!==197)throw Error('Missing original artwork');
 for(const [name,data] of Object.entries(entries)){
  if(!/^(?:back\.webp|marks\.png|card-glyphs\.json|limits\/(?:forbidden|[1-9]\d?|100)\.png|(?:icons\/[\w-]+|attributes\/(?:it|fr|pt|de))\/[\p{L}\w -]+\.png)$/u.test(name))throw Error('Unexpected artwork entry');
  const target=path.resolve('public-media',name);
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.writeFile(target,data);
 }
 console.log('Verified original Veylpack graphics',asset.sha256);
}
build().catch(e=>{console.error(e.message);process.exitCode=1;});
