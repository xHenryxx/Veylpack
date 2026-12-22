'use strict';
const fs = require('node:fs');
const path = require('node:path');
const z = require('node:zlib');
const {isMainThread,Worker,parentPort} = require('node:worker_threads');
const {hash,unpack} = require('../desktop/distribution.cjs');
const {encode,readPrint} = require('../desktop/print.cjs');
const {renderFace} = require('../desktop/localization/card-face-renderer.cjs');
const sharp = require('sharp');
const cache = 'build-cache/prints';
const root = 'build-cache/provider/cards';
const width = 813, height = 1185, strip = 208;
const rgba = {width,height,channels:4};
const empty = Buffer.alloc(0);
const codes = ['en','it','fr','de','pt'];
const revision = hash(Buffer.concat(['scripts/compile.cjs','scripts/skill.cjs','desktop/localization/card-face-renderer.cjs',
  'desktop/localization/terms.json','desktop/print-band.cjs','frontend/src/foil/materials.js',
  'frontend/src/foil/masks.js','public-media/card-glyphs.json'].map(f=>fs.readFileSync(f))));
const sha = value=>hash(JSON.stringify(value));
function target(key){return path.join(cache,key+'.bin');}

// A 208-line interval is 13 rows of 16x16 MCUs. Fixed Huffman tables and
// reset DC predictors make the middle scan reusable without re-encoding.
async function jpeg(raw, pendulum, english){
  const firstText = pendulum ? 3 : 4;
  const top = [], art = [], bottom = [];
  let header;
  for(let y=0, i=0; y<height; y+=strip, i++){
    if(!english && i>0 && i<firstText)continue;
    const h = Math.min(strip,height-y);
    const pixels = raw.subarray(4*width*y,4*width*(y+h));
    const data = await sharp(pixels,{raw:{width,height:h,channels:4}}).removeAlpha()
      .jpeg({quality:95,chromaSubsampling:'4:2:0',optimiseCoding:false}).toBuffer();
    const scan = data.indexOf(Buffer.from([255,218]));
    const sof = data.indexOf(Buffer.from([255,192]));
    if(scan<0 || sof<0 || data[sof+11]!==0x22)throw Error('JPEG encoder layout changed');
    data.writeUInt16BE(height,sof+5);
    const start = scan+2+data.readUInt16BE(scan+2);
    if(!i){
      header = data.subarray(0,start);
      const reset = Buffer.from([255,221,0,4,0,0]);
      reset.writeUInt16BE(Math.ceil(width/16)*strip/16,4);
      top.push(data.subarray(0,scan),reset,data.subarray(scan,start));
    }else if(!header.equals(data.subarray(0,start)))throw Error('Mismatched JPEG tables');
    const parts = !i ? top : i<firstText ? art : bottom;
    parts.push(data.subarray(start,data.length-2),Buffer.from([255,y+h===height ? 217 : 208+i]));
  }
  return {top:Buffer.concat(top),art:Buffer.concat(art),bottom:Buffer.concat(bottom)};
}

// Only the area sampled by the shader carries a spatial field. Store the
// four channels as independent luminance planes so chroma subsampling and
// premultiplied alpha never couple metal, gradient, depth and relief.
async function fieldFor(image,pendulum,analyse){
  const pixels=await sharp(image).resize(288,420,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  const map=analyse(pixels,288,420,pendulum);
  const planes=Buffer.alloc(256*224*4);
  for(let y=0;y<224;y++)for(let x=0;x<256;x++){
    const source=4*((y+76)*288+x+16);
    for(let i=0;i<4;i++)planes[i*256*224+y*256+x]=map[source+i];
  }
  return sharp(planes,{raw:{width:256,height:896,channels:1}}).toColourspace('b-w').jpeg({quality:89}).toBuffer();
}
async function worker(){
  sharp.concurrency(1);
  sharp.cache(false);
  const {geometry,analyse}=await import('../frontend/src/foil/materials.js');
  const {titleMask}=await import('../frontend/src/foil/masks.js');
  parentPort.on('message',async({id,card,rows})=>{
    const report={id,files:{},errors:{},generated:0};
    try{
      const sourceBytes=fs.readFileSync(path.join(root,id+'.jpg'));
      const layout=geometry(card);
      const common=sha([revision,hash(sourceBytes),card.type,card.race,card.name,card.attribute,card.typeline,card.pend_desc,card.desc]);
      let base;
      for(const language of codes){
        const translation=rows[language];
        if(language!=='en' && !translation)continue;
        const key=sha([common,language,translation]);
        const file=target(key);
        if(fs.existsSync(file)){report.files[language]=key;continue;}
        try{
          let pixels;
          if(language==='en'){
            pixels=await sharp(sourceBytes).resize(width,height,{fit:'fill'}).ensureAlpha().raw().toBuffer();
            if(card.type!=='Skill Card')require('../desktop/print-band.cjs')(pixels,rgba);
          }else if(card.type==='Skill Card'){
            pixels=await require('./skill.cjs')(sourceBytes,card,translation,language);
          }else{
            pixels=await renderFace({card,translation,language,sourceBytes,fullResolution:true});
          }
          const parts=await jpeg(pixels,layout[0],language==='en');
          if(language!=='en')base??=fs.readFileSync(target(report.files.en));
          const image=language==='en' ? Buffer.concat([parts.top,parts.art,parts.bottom]) :
            readPrint(base,encode({...parts,ink:empty,field:empty}));
          const plate=await sharp(image,{failOn:'warning'}).extract({left:54,top:59,width:620,height:70}).ensureAlpha().raw().toBuffer();
          const ink=z.deflateRawSync(titleMask(plate,layout[3]));
          const field=language==='en' ? await fieldFor(image,layout[0],analyse) : empty;
          const bytes=encode({...parts,ink,field});
          fs.writeFileSync(file+'.tmp',bytes);
          fs.renameSync(file+'.tmp',file);
          report.files[language]=key;
          report.generated++;
        }catch(e){
          if(language==='en')throw e;
          report.errors[language]=e.message;
        }
      }
    }catch(error){report.fatal=error.message;}
    parentPort.postMessage(report);
  });
}
function inputs(){
  const m=JSON.parse(fs.readFileSync('build-cache/library/library.json'));
  const all={};
  for(const code of codes){
    const p=m.packages.find(p=>p.id==='lang-'+code);
    const blob=fs.readFileSync('build-cache/library/'+p.file);
    if(hash(blob)!==p.sha256)throw Error('Dictionary mismatch');
    all[code]=Object.fromEntries(p.records.map(r=>[r[0].split('/').pop(),JSON.parse(unpack(r,blob))]));
  }
  const jobs=[];
  for(const card of Object.values(all.en)){
    const rows={};
    for(const code of codes.slice(1)){
      const dict=all[code];
      rows[code]=dict[card.id]||(!card.historicalAlias && card.card_images.map(i=>dict[i.id]).find(Boolean));
    }
    for(const {id} of card.card_images)jobs.push({id,card,rows});
  }
  return jobs;
}
async function compile(){
  fs.mkdirSync(cache,{recursive:true});
  const jobs=inputs();
  if(process.argv[2])jobs.length=Math.min(jobs.length,Number(process.argv[2]));
  const result={},missing={},counts={},started=Date.now();
  let next=0,done=0,generated=0;
  const dispatch=()=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename);
    w.on('error',reject);
    function run(){
      if(next>=jobs.length){w.terminate();resolve();}
      else w.postMessage(jobs[next++]);
    }
    w.on('message',r=>{
      if(r.fatal){reject(Error(r.id+' '+r.fatal));w.terminate();return;}
      result[r.id]=r.files;
      for(const code of Object.keys(r.files))counts[code]=(counts[code]||0)+1;
      if(Object.keys(r.errors).length)missing[r.id]=r.errors;
      generated+=r.generated;
      if(++done%250===0)console.log(done,jobs.length,generated,Math.round((Date.now()-started)/1000)+'s',Object.keys(missing).length,'exceptions');
      run();
    });
    run();
  });
  const threads=Math.min(jobs.length,20,Math.max(1,Math.floor(require('os').availableParallelism()*.65)));
  await Promise.all(Array.from({length:threads},dispatch));
  const filename=process.argv[2]?'sample':'index';
  fs.writeFileSync(cache+'/'+filename+'.json',JSON.stringify({result,missing,counts,revision}));
  console.log(counts,{generated,exceptions:Object.keys(missing).length,seconds:(Date.now()-started)/1000});
}
if(!isMainThread)worker().catch(e=>{throw e;});
else if(require.main===module)compile().catch(e=>{console.error(e);process.exit(1);});
module.exports={target,revision,inputs};
