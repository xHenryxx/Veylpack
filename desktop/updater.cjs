'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {latest,compare,download,hash,syncPublic}=require('./distribution.cjs');
const {spawn}=require('node:child_process');
const root=()=>path.join(process.env.LOCALAPPDATA,'Veylpack');
const updates=()=>path.join(root(),'updates');
let ready;
async function acknowledge(){
 const ticket=process.env.VEYLPACK_UPDATE_TICKET;
 if(!/^[a-f0-9]{32}$/.test(ticket))return;
 delete process.env.VEYLPACK_UPDATE_TICKET;
 await fs.writeFile(path.join(updates(),ticket+'.ready'),'ok',{flag:'wx'});
}
async function check(app,data,emit,refresh){
 const release=await latest();
 const current=app.getVersion();
 if(compare(release.version,current)<0)return;
 const sync=syncPublic(data,release).then(changed=>{if(changed)refresh();}).catch(e=>console.warn('Catalog retained',e.message));
 if(compare(release.version,current)>0&&app.isPackaged&&path.resolve(process.execPath).toLowerCase()===path.join(root(),'app','Veylpack.exe').toLowerCase()){
  const portable=process.env.VEYLPACK_PORTABLE;
  const item=release.files.find(f=>f.file===(portable?'Veylpack.exe':'Veylpack_Setup.exe'));
  if(!item||!item.url.endsWith('/v'+release.version+'/'+item.file))throw Error('Missing update');
  if(await fs.readFile(path.join(updates(),'rejected'),'utf8').catch(()=>null)===item.sha256)return sync;
  const original=portable?hash(await fs.readFile(portable)):'-';
  let last=-1;
  const progress=(n,total)=>{
   const percent=Math.floor(n*100/total);
   if(last!==percent){last=percent;emit({version:release.version,percent});}
  };
  try{
   progress(0,item.size);
   await download(updates(),item,progress);
   const helper=path.join(updates(),'Update.exe');
   await fs.copyFile(path.join(process.resourcesPath,'Update.exe'),helper);
   ready={helper,args:[String(process.pid),item.sha256,portable?'portable':'setup',original]};
   emit({version:release.version,percent:100,ready:true});
  }catch(e){emit(null);throw e;}
 }
 await sync;
}
function apply(){
 if(!ready)return;
 const {helper,args}=ready;ready=null;
 const child=spawn(helper,args,{cwd:updates(),windowsHide:true,stdio:'ignore',detached:true});
 child.on('error',e=>console.warn(e.message));
 child.unref();
}
module.exports={acknowledge,check,apply};
