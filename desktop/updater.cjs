'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {latest,compare,hash,allowed,request}=require('./distribution.cjs');
const {upgrade}=require('./installer.cjs');
const {spawn}=require('node:child_process');
const root=()=>path.join(process.env.LOCALAPPDATA,'Veylpack');
const updates=()=>path.join(root(),'updates');
const {once}=require('node:events');
async function acknowledge(){
 const ticket=process.env.VEYLPACK_UPDATE_TICKET;
 if(!/^[a-f0-9]{32}$/.test(ticket))return;
 delete process.env.VEYLPACK_UPDATE_TICKET;
 await fs.writeFile(path.join(updates(),ticket+'.ready'),'ok',{flag:'wx'});
}

async function handoff(folder,args){
 const helper=path.join(folder,'Update.exe');
 await fs.copyFile(path.join(process.resourcesPath,'Update.exe'),helper);
 const child=spawn(helper,args,{cwd:folder,windowsHide:true,stdio:'ignore',detached:true});
 await once(child,'spawn');
 child.unref();
}

// A signed release is selected once. After selection, only an explicit
// offline choice may enter the current UI if staging or handoff failed.
async function start({current,folder,portable,language,emit,choose,
 discover=latest,stage=upgrade,launch=handoff,fetchFile=request,timeout=5500}){
 emit({phase:'checking'});
 let release;
 try{
  release=await discover(AbortSignal.timeout(timeout));
  if(!release||compare(release.version,current)<=0)return {release};
 }catch{return {};} // no verified newer version: keep the local library usable
 const version=release.version;
 const item=release.files.find(f=>f.file===(portable?'Veylpack.exe':'Veylpack_Setup.exe'));
 const rejected=await fs.readFile(path.join(folder,'rejected'),'utf8').catch(()=>null);
 if(rejected&&item?.sha256===rejected)return {};
 for(;;){
  const controller=new AbortController();
  try{
   allowed(item);
   if(!item.url.endsWith('/v'+version+'/'+item.file))throw Error('Missing matching payload');
   await fs.mkdir(folder,{recursive:true});
   const base=portable||path.join(folder,'setup.base');
   let last=-1;
   const progress=(bytes,total)=>{
    if(controller.signal.aborted)return;
    const percent=Math.floor(bytes*100/total);
    if(percent>last){last=percent;emit({phase:'preparing',version,percent});}
   };
   progress(0,item.size);
   const original=portable?hash(await fs.readFile(portable)):'-';
   const deadline=AbortSignal.timeout(15*60*1000);
   const get=(url,options)=>fetchFile(url,{...options,
    signal:AbortSignal.any([controller.signal,deadline,AbortSignal.timeout(120000)])});
   await stage(folder,item,base,progress,get);
   emit({phase:'installing',version});
   await launch(folder,[String(process.pid),item.sha256,portable?'portable':'setup',original,language]);
   return {quit:true};
  }catch{
   controller.abort();
   emit({phase:'failed',version});
   const action=await choose();
   if(action!=='retry')return {quit:action!=='offline'};
  }
 }
}
function eligible(app){
 return app.isPackaged&&!process.env.VEYLPACK_UPDATE_TICKET&&!process.env.VEYLPACK_ROLLBACK&&
  path.resolve(process.execPath).toLowerCase()===path.join(root(),'app','Veylpack.exe').toLowerCase();
}
module.exports={acknowledge,start,eligible,updates};
