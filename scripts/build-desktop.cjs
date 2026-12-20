'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {getMakeNsisPath}=require('app-builder-lib/out/toolsets/windows');
const {version}=require('../package.json');
const root=path.resolve(__dirname,'..');
process.chdir(root);
if(process.platform!=='win32')throw Error('Build on Windows x64.');
for(const dir of ['out','distribution'])fs.mkdirSync(dir,{recursive:true});
const run=(exe,args,env={})=>execFileSync(exe,args,{stdio:'inherit',env:{...process.env,...env}});
run(path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
 ['/nologo','/target:exe','/optimize+','/out:'+path.resolve('out/Storage.exe'),path.resolve('scripts/Storage.cs')]);
run(path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
 ['/nologo','/target:winexe','/optimize+','/out:'+path.resolve('out/Update.exe'),path.resolve('scripts/Update.cs')]);
run(process.execPath,[path.resolve('node_modules/electron-builder/cli.js'),'--win','--dir','--x64']);
const dir=path.resolve('out/win-unpacked');
const hash=crypto.createHash('sha256');
for(const file of ['Veylpack.exe','resources/app.asar','resources/Storage.exe','resources/Update.exe'])hash.update(fs.readFileSync(path.join(dir,file)));
const identity=hash.digest('hex');
async function build(){
 const nsis=await getMakeNsisPath(null);
 for(const setup of [false,true]){
  const args=['/V2','/INPUTCHARSET','UTF8','/DVERSION='+version,'/DIDENTITY='+identity];
  if(setup)args.push('/DSETUP');
  run(nsis.path,[...args,path.resolve('scripts/windows.nsi')],nsis.env);
 }
}
build().catch(e=>{console.error(e.message);process.exitCode=1;});
