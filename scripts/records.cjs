// Pack files contain independently compressed records. A changed record can be
// fetched with one Range request, even if its offset in the new pack changed.
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto');
const {version}=require('../package.json');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const bytes=value=>Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));

function writer(dir,offline){
fs.mkdirSync(dir,{recursive:true});
const packages=[];
function build(id,depends,produce,start=0){
 let part=start,length=0,all=[],records=[];
 const emit=()=>{
  if(!length)return;
  const data=Buffer.concat(all),hash=digest(data),file=id+'-'+part+++'-'+hash.slice(0,16)+'.vpk';
  if(!fs.existsSync(path.join(dir,file))||digest(fs.readFileSync(path.join(dir,file)))!==hash)fs.writeFileSync(path.join(dir,file),data);
  const url=offline?file:'https://github.com/xHenryxx/Veylpack/releases/download/v'+version+'/'+file;
  packages.push({id,version:hash.slice(0,20),depends,file,url,size:length,sha256:hash,records});
  console.log(file,records.length,length);
  all=[];records=[];length=0;
 };
 const ids=new Set();
 produce((name,value)=>{
  if(ids.has(name))throw Error('Duplicate resource '+name);
  ids.add(name);
  const raw=bytes(value);
  const data=/\.(jpg|webp|png|print)$/i.test(name)?raw:z.deflateRawSync(raw,{level:6});
  if(length+data.length>96*1024*1024)emit();
  records.push([name,length,data.length,raw.length,digest(raw),data===raw?0:1]);
  all.push(data);length+=data.length;
 });
 emit();
}
const read=(dir,file)=>fs.readFileSync(path.join(dir,file));
const key=s=>digest(s).slice(0,24);

return {packages,build,read,key};
}
module.exports={writer};
