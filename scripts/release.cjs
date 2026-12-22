// Public delivery list. No globbing and no private transfer input.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {verify,hash,allowed,validate,decodePublished,compare,latest}=require('../desktop/distribution.cjs');
const {version}=require('../package.json');
const library=require('../desktop/content.json');
const {blocks}=require('../desktop/installer.cjs');
const repo='xHenryxx/Veylpack',tag='v'+version;
const folder=require('./delivery.cjs'),pub=path.join(folder,'public');
const read=f=>fs.readFileSync(f);
const artifact=name=>path.join(name.startsWith('packages.')||name.endsWith('.vpk')?pub:folder,name);
const bytes=name=>read(artifact(name));
const parts=['catalog','assets','lang-en','lang-it','lang-fr','lang-de','lang-pt'];
const required=['Veylpack.exe','Veylpack_Setup.exe','Veylpack_Source.zip','packages.json','packages.json.sig'];
const url='https://github.com/'+repo+'/releases/download/'+tag+'/';
function describe(file){
 const value=bytes(file);
 return {file,url:url+file,sha256:hash(value),size:value.length,...(file.endsWith('.exe')?{blocks:blocks(value)}:{})};
}
function git(...args){return execFileSync('git',args,{encoding:'utf8'}).trim();}
function sign(file){
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.resolve('scripts/sign.ps1'),'Sign',artifact(file)],{stdio:'inherit'});
}
function readSigned(file){return verify(bytes(file),bytes(file+'.sig'));}
function checkPackage(p){
 validate(p);
 const blob=bytes(p.file);
 if(hash(blob)!==p.sha256||blob.length!==p.size)throw Error('Asset integrity '+p.file);
 const output={sets:[],media:new Map(),dictionaries:{}};
 decodePublished(p,blob,output);
 if(p.id==='catalog'){
  if(output.sets.length<2000)throw Error('Catalog too small');
  for(const s of output.sets)if(!['TCG','OCG','MD'].includes(s.format)||s.prints.some(r=>r[5]||r[3]))throw Error('Private fields in public index');
 }
 if(p.id.startsWith('lang-')&&!output.dictionaries[p.id.slice(5)]?.ui)throw Error('Missing language');
}
function versionInfo(){
 const info=readSigned('release.json');
 const packages=readSigned('packages.json').packages;
 if(JSON.stringify(info.library)!==JSON.stringify(library))throw Error('Different published library');
 for(const a of [library.manifest,...library.files])allowed(a);
 if(info.version!==version||info.commit!==git('rev-parse','HEAD'))throw Error('Different commit or version');
 if(parts.some(id=>!packages.some(p=>p.id===id)))throw Error('Missing packages');
 const wanted=new Set([...required,...packages.map(p=>p.file)]);
 for(const f of info.files){
  allowed(f);
  if(!wanted.delete(f.file))throw Error('Unknown file');
  const p=packages.find(x=>x.file===f.file);
  if(p&&(p.url!==f.url||p.sha256!==f.sha256))throw Error('Different package');
  if(f.url===url+f.file){
   if(hash(bytes(f.file))!==f.sha256||bytes(f.file).length!==f.size)throw Error('File changed');
   if(f.file.endsWith('.exe')&&JSON.stringify(f.blocks)!==JSON.stringify(blocks(bytes(f.file))))throw Error('Incorrect installer blocks');
   if(p)checkPackage(p);
  }else if(!p)throw Error('Old executable');
 }
 if(wanted.size)throw Error('Incomplete release');
 return info;
}
async function prepare(){
 if(git('status','--porcelain'))throw Error('Commit or remove pending edits before signing');
 const meta=JSON.parse(bytes('packages.json'));
 if(meta.version!==version||meta.channel!=='release')throw Error('Unexpected public package');
 let previous;
 if(process.argv[3]!=='--initial'){
  previous=await latest();
  if(compare(version,previous.version)<=0)throw Error('Increment version first');
 }
 for(const p of meta.packages){
  checkPackage(p);
  const old=previous?.files.find(x=>x.sha256===p.sha256&&x.file===p.file);
  if(old)p.url=old.url;
 }
 fs.writeFileSync(artifact('packages.json'),JSON.stringify(meta));
 sign('packages.json');
 const files=required.map(describe).concat(meta.packages.map(({file,url,sha256,size})=>({file,url,sha256,size})));
 fs.writeFileSync(artifact('release.json'),JSON.stringify({application:'Veylpack',channel:'release',version,schema:1,commit:git('rev-parse','HEAD'),library,files}));
 sign('release.json');
 versionInfo();
 fs.writeFileSync(artifact('SHA256SUMS.txt'),[...files,describe('release.json'),describe('release.json.sig')].map(f=>f.sha256+'  '+f.file).join('\n')+'\n');
}
function draft(){
 const m=versionInfo();
 const gh=process.env.GH_BIN||'gh';
 const call=(...args)=>execFileSync(gh,args,{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
 if(call('api','user','--jq','.login')!=='xHenryxx')throw Error('Wrong account');
 const head=call('api','repos/'+repo+'/commits/main','--jq','.sha');
 if(head!==m.commit)throw Error('Push verified commit to main first');
 const files=m.files.filter(f=>f.url===url+f.file).map(f=>f.file).concat(['release.json','release.json.sig','SHA256SUMS.txt']);
 const notes=read('CHANGELOG.md').toString().split(/^## /m)[1];
 if(!notes?.includes(version))throw Error('Missing changelog');
 fs.writeFileSync(artifact('notes.md'),notes.slice(notes.indexOf('\n')+1));
 console.log(call('release','create',tag,'--repo',repo,'--title','Veylpack '+version,'--target',head,'--draft','--notes-file',artifact('notes.md'),...files.map(artifact)));
}
(async()=>{
 if(['prepare','draft'].includes(process.argv[2])){
  if(process.env.VEYLPACK_CANDIDATE==='1')throw Error('Local candidate only');
  if(process.env.CERTUM_ENABLED!=='true')throw Error('Production signing disabled');
  execFileSync('pwsh',['-NoProfile','-NonInteractive','-File',path.resolve('scripts/verify-signed-build.ps1'),folder],{stdio:'inherit'});
 }
 switch(process.argv[2]){
 case 'prepare':return prepare();
 case 'draft':return draft();
 case 'verify':return versionInfo();
 case 'validate':return JSON.parse(bytes('packages.json')).packages.forEach(checkPackage);
 default:throw Error('Expected validate, prepare, draft or verify');
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
