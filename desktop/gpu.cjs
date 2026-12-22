'use strict';
const {execFileSync}=require('node:child_process');
const path=require('node:path');
function policy(line,flags=[]){
 if(flags.includes('disable-gpu'))return 'disabled';
 if(flags.includes('force_low_power_gpu'))return 'low-power';
 if(flags.includes('force_high_performance_gpu'))return 'high-performance';
 const setting=/\bGpuPreference=([012])\b/i.exec(line)?.[1];
 return setting==='1'?'low-power':setting==='0'?'default':'high-performance';
}
// Electron creates the GPU process before the first WebGL context. Read the
// per-executable selection once, without changing the user's Windows settings.
function configure(app){
 if(process.platform!=='win32')return 'default';
 let line='';
 try{
  line=execFileSync(path.join(process.env.SystemRoot,'System32','reg.exe'),['query',
   'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences','/v',process.execPath],
   {encoding:'utf8',timeout:400,windowsHide:true,stdio:['ignore','pipe','ignore']});
 }catch{/* No per-application graphics preference. */}
 const flags=['force_low_power_gpu','force_high_performance_gpu','disable-gpu'].filter(k=>app.commandLine.hasSwitch(k));
 const requested=policy(line,flags);
 if(!flags.length&&requested!=='default')app.commandLine.appendSwitch(requested==='low-power'?'force_low_power_gpu':'force_high_performance_gpu');
 return requested;
}
const numeric=x=>x!=null&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0?Number(x):null;
const mean=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2):null;
const maxMiB=a=>a.length?+(Math.max(...a)/1048576).toFixed(1):null;
function processGpu(output){
 const adapters=new Map();
 for(const row of output.split(/\r?\n/)){
  const [sample,index,instance,raw]=row.split('\t');
  const value=numeric(raw);
  if(!instance||value==null)continue;
  const [luid,engine]=instance.split('_eng_');
  if(!adapters.has(luid))adapters.set(luid,new Map());
  const samples=adapters.get(luid);
  if(!samples.has(sample))samples.set(sample,[new Map(),null,null]);
  const s=samples.get(sample);
  if(index==='0')s[0].set(engine,(s[0].get(engine)||0)+value);
  else if(index==='1'||index==='2')s[index]=(s[index]??0)+value;
 }
 return [...adapters].map(([luid,series])=>{
  const rows=[...series.values()];
  const used=rows.filter(s=>s[0].size).map(s=>Math.min(100,Math.max(...s[0].values())));
  return {luid,samples:used.length,busiestEnginePercent:mean(used),dedicatedMiB:maxMiB(rows.map(s=>s[1]).filter(x=>x!=null)),sharedMiB:maxMiB(rows.map(s=>s[2]).filter(x=>x!=null))};
 });
}
function nvidiaSystem(output){
 const devices=new Map();
 for(const row of output.trim().split(/\r?\n/)){
  const [name,usage,used,total]=row.split(',').map(v=>v.trim());
  if(!name||!numeric(total))continue;
  if(!devices.has(name))devices.set(name,{name,usage:[],used:[],totalMiB:numeric(total)});
  const d=devices.get(name);
  if(numeric(usage)!=null)d.usage.push(+usage);
  if(numeric(used)!=null)d.used.push(+used);
 }
 return [...devices.values()].map(d=>({name:d.name,averagePercent:mean(d.usage),maxUsedMiB:d.used.length?Math.max(...d.used):null,totalMiB:d.totalMiB}));
}
module.exports={configure,policy,nvidiaSystem,processGpu};
