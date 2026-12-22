'use strict';
// Maintainer-only decode test. Exercise the same byte joins and mask decode as
// the offline client for every alternate illustration and available language.
const path=require('node:path');
const sharp=require('sharp');
const z=require('node:zlib');
const fs=require('node:fs/promises');
const pin=require('../desktop/content.json');
const {checkManifest}=require('../desktop/library.cjs');
const {readPrint}=require('../desktop/print.cjs');
const {readRecord}=require('../desktop/print-store.cjs');
const {parallel,hash}=require('../desktop/distribution.cjs');
const dir=path.resolve('build-cache','library');
async function decode(image,width,height){
 const {info}=await sharp(image,{failOn:'warning',limitInputPixels:2e6}).raw().toBuffer({resolveWithObject:true});
 if(info.width!==width||info.height!==height)throw Error('Incorrect dimensions');
}
async function check(){
 const compressed=await fs.readFile(path.join(dir,pin.manifest.file));
 if(hash(compressed)!==pin.manifest.sha256)throw Error('Unverified index');
 const manifest=checkManifest(z.gunzipSync(compressed),pin);
 const byId=new Map(),counts={};
 for(const p of manifest.packages){
  if(!p.id.startsWith('faces-'))continue;
  for(const record of p.records){
   const [,language,id]=record[0].split('/');
   if(!byId.has(id))byId.set(id,{});
   byId.get(id)[language]=()=>readRecord(path.join(dir,p.file),record);
  }
 }
 sharp.cache(false);
 sharp.concurrency(1);
 await parallel([...byId],6,async([id,languages])=>{
  const base=await languages.en();
  for(const [code,read] of Object.entries(languages)){
   try{
    const {image,field,ink}=readPrint(base,code==='en'?null:await read(),true);
    if(ink.length!==43400)throw Error('Incomplete name mask');
    await decode(image,813,1185);
    if(code==='en')await decode(field,256,896);
    counts[code]=(counts[code]||0)+1;
   }catch(error){throw new Error(code+'/'+id+' '+error.message);}
  }
 });
 console.log('Decoded all prints and fields',counts);
}
check().catch(error=>{console.error(error);process.exitCode=1;});
