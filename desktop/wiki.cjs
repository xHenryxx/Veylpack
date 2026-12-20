const fs=require('node:fs/promises'),path=require('node:path');
const topics={fandom:['yugioh.fandom.com','TCG Booster Packs','OCG Booster Packs'],yugipedia:['yugipedia.com','All sets']};
async function index(key,previous={},max=1){
 const [host,...categories]=topics[key];
 const pages=new Map(previous.pages||[]);
 let cursor=previous.cursor||{},topic=previous.topic||0;
 for(let i=0;i<max;i++){
  const params=new URLSearchParams({action:'query',list:'categorymembers',cmtitle:'Category:'+categories[topic],cmnamespace:'0',cmlimit:'500',format:'json',...cursor});
  const url='https://'+host+'/api.php?'+params;
  let json;
  for(let n=0;n<2;n++)try{
   const r=await fetch(url,{signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error(String(r.status));
   json=await r.json();if(!json.query?.categorymembers?.length)throw Error('Empty category');
   break;
  }catch(e){if(n)throw e;await new Promise(r=>setTimeout(r,2000))}
  for(const p of json.query.categorymembers)pages.set(p.pageid,p.title);
  cursor=json.continue||{};
  if(!json.continue){topic=(topic+1)%categories.length;if(!topic)break}
  if(i+1<max)await new Promise(r=>setTimeout(r,1100));
 }
 return {pages:[...pages],topic,cursor};
}
async function update(root,key,seed){
 const file=path.join(root,key+'-candidates.json');
 const previous=await fs.readFile(file,'utf8').then(JSON.parse).catch(()=>null);
 const data=await index(key,previous?.pages?previous:seed);
 await require('./cache').atomicWrite(file,JSON.stringify(data));
 return data;
}
module.exports={topics,index,update};
