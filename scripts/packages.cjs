const fs=require('node:fs'),path=require('node:path');
const {version}=require('../package.json');
const languages=['en','de','fr','it','pt'];
// Compatibility packages for installed 3.1 clients. The independent, signed
// library carries full published text, illustrations and versioned artwork.
const dir=path.join(require('./delivery.cjs'),'public');
const {packages,build,key,read}=require('./records.cjs').writer(dir,false);
const buffer=fs.readFileSync('build-cache/public-ygojson.zip');
const db={hash:require('node:crypto').createHash('sha256').update(buffer).digest('hex'),
 sets:require('../desktop/editions.cjs').compile(buffer)};
require('../frontend/src/printings.mjs').normalizeCatalog([],db.sets);
const terms=require('../desktop/localization/terms.json');
const ui=require('../frontend/src/i18n/ui.json');

 // Public files contain only factual print references and original dictionaries.
 // No illustrations, card text, scans, translated names or personal directories.
 build('catalog',[],add=>{
  for(const s of db.sets){
   const {format,name,date,dateRegion,pid,region,prints,cover}=s;
   const safeCover=/^https:\/\/ms\.yugipedia\.com\//.test(cover)?cover:undefined;
   add('index/'+key(JSON.stringify([format,name,region,pid,date])),{format,name,date,dateRegion,pid,region,cover:safeCover,
    prints:prints.map(([id,r,code,art,k,,img,...tail])=>[id,r,code,null,k,null,img,...tail])});
  }
 });
 build('assets',[],add=>{
  for(const name of ['marks.png','card-glyphs.json'])add('media/'+name,read('public-media',name));
  for(const file of fs.readdirSync('public-media/icons',{recursive:true}))if(file.endsWith('.png'))add('media/icons/'+file.replaceAll('\\','/'),read('public-media/icons',file));
 });
 for(const lang of languages)build('lang-'+lang,['assets'],add=>{
  for(const [kind,dict] of Object.entries({ui,terms}))for(const [k,v] of Object.entries(dict)){
   if(typeof v?.[lang]==='string')add('dict/'+lang+'/'+kind+'/'+key(k),[k,v[lang]]);
  }
  if(lang!=='en')for(const file of fs.readdirSync('public-media/attributes/'+lang)){
   const name='attributes/'+lang+'/'+file;
   add('media/'+name,read('public-media',name));
  }
 });

fs.writeFileSync(path.join(dir,'packages.json'),JSON.stringify({application:'Veylpack',channel:'release',schema:1,version,catalog:db.hash,packages}));
