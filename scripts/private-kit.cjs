const fs=require('node:fs'),path=require('node:path');
const {version}=require('../package.json');
const languages=['en','de','fr','it','pt'];
// Private, local transfer only. No release output, networking, upload or credentials.
const root=process.argv[2],languageDir=process.argv[3];
const dir=path.resolve('../offline-private/Veylpack_Data');
const {packages,build,read,key}=require('./records.cjs').writer(dir,true);
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const db=load(path.join(root,'editions.json')),list=load(path.join(root,'cards.json')).data;
const products=load(path.join(root,'products.json'));

 build('catalog',[],add=>{
  for(const c of list)add('row/cards/'+c.id,c);
  for(const p of products)add('row/products/'+key(p.set_name),p);
  const {sets,...summary}=db;
  add('editions-meta.json',summary);
  sets.forEach((s,i)=>add('row/sets/'+key(JSON.stringify([s.format,s.name,s.region,s.pid,s.date])),s));
  const {schema,version,setsHash,checkedAt}=load(path.join(root,'manifest.json'));
  add('manifest.json',{schema,version,setsHash,checkedAt,images:{}});
 });
 build('product-images',['catalog'],add=>{
  for(const group of ['products','covers'])for(const f of fs.readdirSync(path.join(root,group)).sort()){
   if(group==='products'?!/^[\w.-]+\.jpg$/i.test(f):!/^[a-f0-9]{20}\.webp$/.test(f))continue;
   add(group+'/'+f,read(path.join(root,group),f));
  }
 });
 for(const lang of languages){
  build('lang-'+lang,['catalog'],add=>{
   if(lang==='en'){add('locale/en.json',{source:'cards.json',records:list.length});return}
   const d=path.join(lang==='it'?root:languageDir,'languages',lang);
   const meta=load(path.join(d,'manifest.json'));
   const raw=read(d,meta.cardsFile);
   if(digest(raw)!==meta.hash)throw Error('Translation integrity');
   for(const [id,row] of Object.entries(JSON.parse(raw)))add('row/'+lang+'/'+id,row);
  });
 }
 build('card-images',['catalog'],add=>{
  const wanted=new Set(list.flatMap(c=>(c.card_images||[]).map(x=>x.id+'.jpg')));
  for(const f of [...wanted].sort())if(/^\d+\.jpg$/.test(f)&&fs.existsSync(path.join(root,'cards',f)))add('cards/'+f,read(path.join(root,'cards'),f));
 });
fs.writeFileSync(path.join(dir,'offline.json'),JSON.stringify({application:'Veylpack',channel:'offline',schema:1,version,catalog:db.hash,packages}));
