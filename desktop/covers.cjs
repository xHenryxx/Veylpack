const path=require('node:path');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {atomicWrite}=require('./cache');
const links=require('./cover-links.json');
const urls=new Map(),pending=new Map();
const queue=[];
let active=0;
function register(sets,legacy){
 const index={...legacy,...links.index};
 for(const [id,url] of Object.entries(links.urls))urls.set(id,url);
 for(const {format,name,cover} of sets){
  const key=format+':'+name;
  if(index[key]||!cover||!/^https:\/\/ms\.yugipedia\.com\//.test(cover)||/logo|noimage|placeholder/i.test(cover))continue;
  const id=createHash('sha256').update(cover).digest('hex').slice(0,20);
  urls.set(id,cover);index[key]=id;
 }
 return index;
}
function drain(){
 while(active<3&&queue.length){
  active++;
  const {job,resolve}=queue.shift();
  job().catch(()=>null).then(resolve).finally(()=>{active--;drain()});
 }
}
async function obtain(root,name){
 if(!/^[a-f0-9]{20}\.webp$/.test(name))return;
 const target=path.join(root,'covers',name);
 try{await fs.access(target);return target}catch{}
 const url=urls.get(name.slice(0,20));
 if(!url||new URL(url).origin!=='https://ms.yugipedia.com')return;
 if(!pending.has(target)){
  const job=async()=>{
   // The old media host redirects to the CDN. Never follow arbitrary redirects.
   const asset=new URL(url);
   asset.hostname='img.yugipedia.com';
   asset.pathname=asset.pathname.replace(/^\/+/, '/');
   const r=await fetch(asset,{signal:AbortSignal.timeout(15000),redirect:'error'});
   if(!r.ok||Number(r.headers.get('content-length'))>16777216)return;
   const body=Buffer.from(await r.arrayBuffer());
   if(body.length>16777216)return;
   const data=await require('sharp')(body,{limitInputPixels:40000000}).resize({width:540,height:720,fit:'inside',withoutEnlargement:true}).webp({quality:91}).toBuffer();
   await atomicWrite(target,data);
   return target;
  };
  pending.set(target,new Promise(resolve=>{queue.push({job,resolve});drain()}).finally(()=>pending.delete(target)));
 }
 return pending.get(target);
}
let fetching;
function sync(root,index,notify){
 if(fetching)return fetching;
 const work=async()=>{
  const existing=new Set(await fs.readdir(path.join(root,'covers')).catch(()=>[]));
  const queue=[...new Set(Object.values(index))].filter(id=>!existing.has(id+'.webp')&&urls.has(id));
  async function next(){
   while(queue.length){
    const id=queue.shift();
    if(await obtain(root,id+'.webp'))notify(id);
    await new Promise(resolve=>setTimeout(resolve,300));
   }
  }
  await Promise.all([next(),next()]);
 };
 return fetching=work().finally(()=>{fetching=null});
}
module.exports={register,obtain,sync};
