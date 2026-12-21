// Pack the exact production artwork. Reference footage and source font files
// are not runtime resources. Keep the approved render-ready glyph paths.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {zipSync}=require('fflate');
const {hash}=require('../desktop/distribution.cjs');
const [assets,project]=process.argv.slice(2);
if(!assets||!project)throw Error('Expected the original asset and design directories');
const entries={};
function use(file,original){ entries[file]=fs.readFileSync(original); }
const checks=new Map();
for(const name of fs.readdirSync(assets,{recursive:true})){
 if(!name.endsWith('.png'))continue;
 checks.set(hash(fs.readFileSync(path.join(assets,name))),name);
}
for(const [role,dir] of [['icons','frontend/public/ui/icons'],['attributes','desktop/attributes']]){
 const base=path.join(project,dir);
 for(const name of fs.readdirSync(base,{recursive:true}).sort()){
  if(!name.endsWith('.png'))continue;
  const file=role+'/'+name.replaceAll('\\','/');
  if(!/^(?:icons\/(?:12_SYMBOLS|25_MONSTER_TYPES|6_SOTTOTIPI|8_TIPOLOGIE|SPELL-TRAP)|attributes\/(?:it|fr|de|pt))\/[\p{L} -]+\.png$/u.test(file))throw Error(file);
  const original=checks.get(hash(fs.readFileSync(path.join(base,name))));
  if(!original)throw Error('Missing original: '+name);
  use(file,path.join(assets,original));
 }
}
if(Object.keys(entries).length!==93)throw Error('Expected exactly 57 icons and 36 translated attributes');
for(const f of ['back.webp','marks.png'])use(f,path.join(project,'frontend/src/foil',f));
use('card-glyphs.json',path.join(project,'desktop/localization/card-glyphs.json'));
for(const f of ['forbidden',...Array.from({length:100},(_,i)=>i+1)]){
 use('limits/'+f+'.png',path.join(project,'frontend/src/limitations_icons',f+'.png'));
}
const packed=zipSync(entries,{level:6,mtime:new Date(2026,0,1)});
fs.mkdirSync('build-cache/library',{recursive:true});
fs.writeFileSync('build-cache/library/graphics.zip',packed);
console.log(Object.keys(entries).length,'original resources',packed.length,hash(packed));
