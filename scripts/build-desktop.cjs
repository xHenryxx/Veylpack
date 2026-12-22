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
const delivery=require('./delivery.cjs');
const preview=process.env.VEYLPACK_CANDIDATE==='1';
for(const dir of ['out',delivery])fs.mkdirSync(dir,{recursive:true});
const run=(exe,args,env={})=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true,env:{...process.env,...env}});
const repack=process.argv.includes('--repack');
if(!repack){
const attr=path.resolve('out/Version.cs');
fs.writeFileSync(attr,'using System.Reflection;\n[assembly:AssemblyCompany("xHenryx")]\n[assembly:AssemblyCopyright("Copyright (c) 2026 xHenryx and Veylpack contributors")]\n[assembly:AssemblyProduct("Veylpack")]\n[assembly:AssemblyVersion("'+version+'.0")]\n[assembly:AssemblyFileVersion("'+version+'.0")]\n');
run(path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
 ['/nologo','/target:exe','/optimize+','/out:'+path.resolve('out/Storage.exe'),attr,path.resolve('scripts/Storage.cs')]);
run(path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
 ['/nologo','/target:winexe','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/optimize+','/out:'+path.resolve('out/Update.exe'),attr,path.resolve('scripts/Update.cs')]);
run(process.execPath,[path.resolve('node_modules/electron-builder/cli.js'),'--win','--dir','--x64',...(preview?['--config.extraMetadata.veylpackChannel=preview']:[])]);
 }else{
 for(const name of ['Veylpack.exe','resources/Storage.exe','resources/Update.exe'])
  fs.copyFileSync(path.join('out/signed-inner',name),path.join('out/win-unpacked',name));
}
const dir=path.resolve('out/win-unpacked');
const hash=crypto.createHash('sha256');
for(const file of ['Veylpack.exe','resources/app.asar','resources/Storage.exe','resources/Update.exe'])hash.update(fs.readFileSync(path.join(dir,file)));
const identity=hash.digest('hex');
async function build(){
 const nsis=await getMakeNsisPath(null);
 for(const setup of [false,true]){
  const args=['/V2','/INPUTCHARSET','UTF8','/DVERSION='+version,'/DDELIVERY='+delivery,'/DIDENTITY='+identity];
  if(preview)args.push('/DPREVIEW');
  if(setup){
   args.push('/DSETUP');
   if(!repack){
    run(nsis.path,[...args,'/DCAPTURE',path.resolve('scripts/windows.nsi')],nsis.env);
    run(path.resolve('out/make-uninstaller.exe'),['/S']);
   }
   if(repack)args.push('/DSIGNED_INNER');
  }
  run(nsis.path,[...args,path.resolve('scripts/windows.nsi')],nsis.env);
 }
}
build().catch(e=>{console.error(e.message);process.exitCode=1;});
