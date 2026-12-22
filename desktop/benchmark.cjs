'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {app}=require('electron');
const {execFile}=require('node:child_process');
const {processGpu,nvidiaSystem}=require('./gpu.cjs');
async function windowsSamples(pids){
 if(process.platform!=='win32')return [];
 const helper=app.isPackaged?path.join(process.resourcesPath,'Storage.exe'):path.join(__dirname,'../out/Storage.exe');
 try{
  const {stdout}=await require('node:util').promisify(execFile)(helper,['--gpu',...pids.map(String)],{windowsHide:true,timeout:4800,maxBuffer:4194304});
  return processGpu(stdout);
 }catch{return [];}
}

// Process I/O includes filesystem, network and device transfers. Do not equate
// these counters with physical SSD traffic or aggregate unrelated processes.
async function counters(pids){
 const helper=app.isPackaged?path.join(process.resourcesPath,'Storage.exe'):path.join(__dirname,'../out/Storage.exe');
 const call=require('node:util').promisify(execFile);
 try{
  const {stdout}=await call(helper,['--io',...pids.map(String)],{windowsHide:true,timeout:3000});
  return new Map(stdout.trim().split(/\r?\n/).map(row=>row.split('\t').map(Number)).filter(r=>r.length===5).map(([id,...counts])=>[id,counts]));
 }catch{return new Map();}
}
function difference(before,after){
 let processes=0;
 const sums=[0,0,0,0];
 for(const [id,values] of after){
  if(!before.has(id))continue;
  processes++;
  values.forEach((value,i)=>sums[i]+=Math.max(0,value-before.get(id)[i]));
 }
 const [reads,writes,readBytes,writtenBytes]=sums;
 return processes?{processes,reads,writes,readBytes,writtenBytes}:null;
}

// Opt-in, local-only benchmark. No deck edits, server calls or telemetry.
module.exports=async function benchmark(win,output,started,interactive){
 const wc=win.webContents;
 const run=source=>wc.executeJavaScript(source,true);
 const result={version:app.isPackaged?app.getVersion():require('../package.json').version,electron:process.versions.electron,processor:require('node:os').cpus()[0]?.model,ram:require('node:os').totalmem(),cases:{}};
 const save=()=>fs.writeFile(output,JSON.stringify(result,null,2));
 const wait=async cond=>{
  for(let i=0;i<200;i++){if(await run('Boolean('+cond+')'))return;await sleep(75);}
  throw Error('Timed out waiting for '+cond);
 };
 const tab=i=>'document.querySelectorAll(".app-tab")['+i+'].click()';
 const time=async expr=>Math.round(await run('(async()=>{const t=performance.now();'+expr+';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return performance.now()-t})()'));
 const metrics=()=>app.getAppMetrics().reduce((r,x)=>{
  r.cpu+=x.cpu.percentCPUUsage;
  r.workingSetMiB+=x.memory.workingSetSize/1024;
  r.processes.push(x.pid);
  return r;
 },{cpu:0,workingSetMiB:0,processes:[]});
 let restore=false;
 async function measure(name,action){
  let nvidia='';
  const processSamples=windowsSamples(app.getAppMetrics().map(m=>m.pid));
  const child=process.platform==='win32'&&execFile(path.join(process.env.SystemRoot,'System32','nvidia-smi.exe'),
   ['--query-gpu=name,utilization.gpu,memory.used,memory.total','--format=csv,noheader,nounits','-lms','500'],{windowsHide:true,timeout:8500});
  child?.on('error',()=>{});
  child?.stdout?.on('data',d=>{nvidia+=String(d);});
  const before=await counters(app.getAppMetrics().map(m=>m.pid));
  const a=metrics();
  const sampler=action?.quantity?require('./opening-benchmark.cjs'):sample;
  const frames=await run('('+sampler.toString()+')('+JSON.stringify(action)+')');
  const end=metrics();child?.kill();
  const devices=nvidiaSystem(nvidia);
  const processAdapters=await processSamples;
  const actual=devices.find(d=>result.gallery.renderer?.toLowerCase().includes(d.name.toLowerCase()));
  result.cases[name]={...frames,processIO:difference(before,await counters(end.processes)),cpuPercent:+end.cpu.toFixed(2),peakWorkingSetMiB:Math.round(Math.max(a.workingSetMiB,end.workingSetMiB)),
    gpuSystem:actual||null,nvidiaDevices:devices,gpuProcess:processAdapters.length?processAdapters:null};
  await save();
 }
 try{
  if(!wc.debugger.isAttached())wc.debugger.attach('1.3');
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
  await wc.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await wait('document.querySelectorAll(".app-tab").length===2');
  result.startupMs=(interactive||Date.now())-started;
  result.rasterization=app.getGPUFeatureStatus().rasterization;
  result.gpu=await require('./hardware.cjs').info();
  result.packsMs=await time(tab(0));await sleep(650);
  await wait('document.querySelector(".rg-switch")');
  const opened=Date.now();
  if(process.argv.includes('--opening')){
   result.gallery=await run('({width:innerWidth,height:innerHeight,renderer:document.documentElement.dataset.renderer,quality:document.documentElement.dataset.graphics,mode:document.documentElement.dataset.operation})');
   for(const [name,quantity,skip] of [['one',1,false],['twenty',20,false],['skip',1,true]]){
    await measure(name,{quantity,skip});
    await sleep(850);
   }
   result.completed=true;
   return result;
  }
  result.galleryMs=await time('document.querySelector(".rg-switch").click()');
  await wait('document.querySelector(".rg-card canvas[data-backend]")');
  result.firstFoilMs=Date.now()-started;
  result.galleryToFoilMs=Date.now()-opened;
  await sleep(2200);
  result.gallery=await run('({language:document.documentElement.lang,textureBudgetMiB:Number(document.documentElement.dataset.textureBudget)||null,width:innerWidth,height:innerHeight,backend:document.querySelector(".rg-card canvas[data-backend]")?.dataset.backend,renderer:document.documentElement.dataset.renderer,quality:document.documentElement.dataset.graphics,mode:document.documentElement.dataset.operation})');
  await measure('gallery','still');
  await measure('scroll','scroll');
  result.deckMs=await time(tab(1));await sleep(400);
  if(await run('!!document.querySelector(".card-cell")')){
   const reveal='document.querySelector(".rarity-reveal input")';
   const off=await run('!'+reveal+'?.checked');
   if(off){await run(reveal+'?.click()');restore=true;}
   await sleep(1900);await measure('deck','still');
   if(off){await run(reveal+'?.click()');restore=false;}
  }
  result.returnMs=await time(tab(0));await sleep(500);
  await measure('return','still');
  await run('document.querySelector(".rg-scroll").scrollTop=0;document.querySelector(".rg-card:has(canvas)").click()');
  await wait('document.querySelector(".rg-front canvas[data-backend]")');await sleep(450);
  await measure('rotation','turn');
  await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
  result.completed=true;
 }catch(error){result.error=String(error);}
 finally{
  if(restore)await run('document.querySelector(".rarity-reveal input:checked")?.click()').catch(()=>{});
  if(wc.debugger.isAttached())wc.debugger.detach();
  await save();
 }
 return result;
};
function sample(action){
 const scroll=document.querySelector('.rg-scroll'),turn=document.querySelector('.rg-turn');
 const visible=()=>Array.from(document.querySelectorAll('canvas[data-backend]')).filter(el=>{
  const r=el.getBoundingClientRect();return r.width&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight&&el.checkVisibility({visibilityProperty:true});
 });
 const cards=visible();
 const stats=window.veylpackTextureStats,startStats={...stats};
 const gaps=[],counts=new Map();
 let previous,first;
 const observe=new MutationObserver(entries=>{for(const e of entries)counts.set(e.target,(counts.get(e.target)||0)+1);});
 for(const c of cards)observe.observe(c,{attributes:true,attributeFilter:['data-inclination']});
 const origin=scroll?.scrollTop||0;
 const tracked=new Set(cards);
 return new Promise(resolve=>{
  function tick(now){
   if(previous)gaps.push(now-previous);
   previous=now;first??=now;
   const elapsed=now-first;
   if(action==='scroll'){
    if(gaps.length%8===0)for(const c of scroll.querySelectorAll('canvas[data-material]'))if(!tracked.has(c)){
     tracked.add(c);observe.observe(c,{attributes:true,attributeFilter:['data-inclination']});
    }
    scroll.scrollTop=origin+840*(1-Math.cos(elapsed/480));
   }
   if(action==='turn'){
    const a=elapsed*.003;
    turn.style.transform='rotateY('+a+'rad) rotateX('+Math.sin(a)*.3+'rad)';
    turn.firstElementChild.dispatchEvent(new CustomEvent('orient',{detail:[Math.sin(a),Math.cos(a)]}));
   }
   if(elapsed<3000)return requestAnimationFrame(tick);
   observe.disconnect();
   gaps.sort((a,b)=>b-a);
   const worst=gaps.slice(0,Math.max(1,Math.ceil(gaps.length*.01)));
   const round=v=>Math.round(v*10)/10;
   const gpuTextures=stats&&{draws:stats.draws-startStats.draws,uploads:stats.uploads-startStats.uploads,uploadBytes:stats.bytes-startStats.bytes,residentMiB:stats.residentMiB??null,coldRequests:stats.misses-startStats.misses};
   resolve({gpuTextures,visible:cards.length,frameTimeMs:round(elapsed/gaps.length),gapsOver25ms:gaps.filter(n=>n>25).length,fps:round(1000*gaps.length/elapsed),minimum:round(1000/gaps[0]),low1:round(1000*worst.length/worst.reduce((n,a)=>n+a,0)),p99ms:round(worst.at(-1)),longFrames:gaps.filter(n=>n>34).length,
    foilUpdatesPerSecond:round([...counts.values()].reduce((a,b)=>a+b,0)*1000/elapsed),jsHeapMiB:round(performance.memory.usedJSHeapSize/1048576)});
  }
  requestAnimationFrame(tick);
 });
}
