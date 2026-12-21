// Content-defined blocks resynchronize after insertions in a non-solid NSIS payload.
// Each block and the reconstructed executable are covered by the signed release.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {allowed,download,hash,parallel,request}=require('./distribution.cjs');
const {atomicWrite}=require('./cache');
const {readRange}=require('./library.cjs');
const min=65536,max=1048576;
const gear=Uint32Array.from({length:256},(_,i)=>parseInt(hash('Veylpack/'+i).slice(0,8),16));
function blocks(data){
 const rows=[];
 for(let left=0;left<data.length;){
  const limit=Math.min(data.length,left+max);
  let right=Math.min(left+min,limit),rolling=0;
  while(right<limit){
   rolling=((rolling<<1)+gear[data[right++]])>>>0;
   if((rolling&0x3ffff)===0)break;
  }
  rows.push([right-left,hash(data.subarray(left,right))]);left=right;
 }
 return rows;
}
async function upgrade(folder,item,base,progress=()=>{},get=request){
 allowed(item);
 if(!/^Veylpack(_Setup)?\.exe$/.test(item.file))throw Error('Not an installer');
 const file=path.join(folder,item.file);
 const cached=await fs.stat(file).catch(()=>null);
 if(cached?.size===item.size&&hash(await fs.readFile(file))===item.sha256){progress(item.size,item.size);return file;}
 const stat=await fs.stat(base).catch(()=>null);
 if(!item.blocks||!stat?.isFile()||stat.size>512*1024*1024)return download(folder,item,progress,get);
 const old=await fs.readFile(base),source=new Map();
 let pos=0;
 for(const [length,digest] of blocks(old)){
  source.set(digest,old.subarray(pos,pos+length));pos+=length;
 }
 const result=Buffer.alloc(item.size),ranges=[];
 let complete=0,offset=0;
 for(const [n,key] of item.blocks){
  if(!Number.isSafeInteger(n)||n<=0||n>max||offset+n>result.length||!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid installer block');
  const bytes=source.get(key),last=ranges.at(-1);
  if(bytes?.length===n){bytes.copy(result,offset);complete+=n;}
  else if(last&&last[1]+last[2]===offset&&last[2]+n<8*max)last[2]+=n;
  else ranges.push([null,offset,n]);
  offset+=n;
 }
 if(offset!==item.size)throw Error('Invalid installer length');
 progress(complete,item.size);
 await parallel(ranges,3,async row=>{
  const data=await readRange(item,row,row,get);
  data.copy(result,row[1]);
  complete+=data.length;progress(complete,item.size);
 });
 if(hash(result)!==item.sha256)throw Error('Installer verification failed');
 await atomicWrite(file,result);
 return file;
}
module.exports={blocks,upgrade};
