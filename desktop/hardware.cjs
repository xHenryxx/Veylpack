'use strict';
const os=require('node:os');
const {execFile}=require('node:child_process');
const profile={ramMB:Math.round(os.totalmem()/1048576),threads:os.availableParallelism(),adapters:[],vramMB:0};
function info(){return {...profile};}
function detect(app,preference){
 profile.preference=preference;
 const adapters=app.getGPUInfo('complete').then(({gpuDevice=[]})=>{
  profile.adapters=gpuDevice.map(d=>({name:d.deviceString||d.driverVendor,vendor:d.vendorId,active:d.active}));
  profile.features=app.getGPUFeatureStatus();
 });
 if(process.platform!=='win32')return adapters;
 // AdapterRAM in Win32_VideoController truncates 64-bit amounts. Read the
 // display-driver DWORD/QWORD as a hint only, never as an allocation target.
 const memory=new Promise(resolve=>{
  const cmd=String.raw`Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue | ForEach-Object { if($_.DriverDesc -and $_.'HardwareInformation.qwMemorySize') { [pscustomobject]@{name=$_.DriverDesc;mb=[int64]($_.'HardwareInformation.qwMemorySize'/1MB)} } } | ConvertTo-Json -Compress`;
  const powershell=require('node:path').join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  execFile(powershell,['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,timeout:5000},(error,stdout)=>{
   try{
    if(!error&&stdout){
     profile.memory=[].concat(JSON.parse(stdout)).filter(v=>v.mb>0&&v.mb<1048576);
     profile.vramMB=Math.max(0,...profile.memory.map(v=>v.mb));
    }
   }catch{/* Driver without a readable budget. */}
   resolve();
  });
 });
 return Promise.all([adapters,memory]);
}
module.exports={info,detect};
