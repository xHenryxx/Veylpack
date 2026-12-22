import React,{useEffect,useRef} from 'react';
import {presented} from '../FrameMeter';
import Renderer from './engine.worker.js?worker&inline';
const marksURL='ygo-data://media/marks.png';
document.documentElement.style.setProperty('--stamp','url("'+marksURL+'")');
import {geometry,profiles,seedFor} from './materials';
import './foil.css';

let atlas;
function startRenderer(){
 const renderer=new Renderer();
 // A bitmap decoded from an image on ygo-data: is tainted in the file: document.
 // Decode the bounded, fixed IPC payload locally to make the transfer origin-clean.
 atlas=(async()=>{
   try{
     const bytes=await window.electronAPI.foilAtlas();
     const m=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
     const hardware=await window.electronAPI.hardwareInfo?.()||{};
     renderer.postMessage({marks:m,hardware},[m]);return;
   }catch(error){console.error('Original foil atlas unavailable',error);}
 })();
 return renderer;
}
let worker,seq=0,scheduled=false;
const active=new Map();
const diagnostics=window.electronAPI?.startup?.diagnostic;
const textureStats=diagnostics?(window.veylpackTextureStats={draws:0,uploads:0,bytes:0,misses:0,residentMiB:0}):null;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const visible=new Set();
let batchLimit=12,scrollUntil=0;
document.addEventListener('scroll',()=>{scrollUntil=performance.now()+96;},{passive:true,capture:true});
const maxInFlight=()=>compact()?Math.max(6,Math.floor(batchLimit*.7)):batchLimit;
const compact=()=>document.documentElement.dataset.operation==='speed';
const pending=new Set(),live=new Set(),sources=new Map();
const quality=()=>document.documentElement.dataset.graphics||'medium';
// Chromium replays pointer coordinates on focus/restore. Only real movement
// should change the light vector after a window transition.
let restoring=false,anchor=null,resumed=0;
function holdPointer(){
 restoring=true;anchor=null;resumed=performance.now();
 for(const t of live){
  t.hover=false;
  if(!t.drag&&t.manual&&!t.img.closest('.held'))t.tilt=t.manual.slice();
 }
}
window.addEventListener('blur',holdPointer);
window.addEventListener('focus',holdPointer);
document.addEventListener('visibilitychange',holdPointer);
window.addEventListener('pointermove',e=>{
 if(!e.isTrusted||!document.hasFocus())return;
 const lastPointer=[e.clientX,e.clientY];
 if(!restoring)return;
 if(!anchor){anchor=lastPointer;return}
 if(Math.hypot(anchor[0]-e.clientX,anchor[1]-e.clientY)<2)return;
 restoring=false;
 for(const t of live)if(!t.viewer&&!t.drag&&!t.img.parentElement.contains(e.target)){
  t.tilt=[0,0];t.hover=false;
  t.canvas.style.transform=t.img.style.transform='';
 }
},true);
window.addEventListener('pointerdown',()=>{restoring=false},true);
const clamp=x=>Math.max(-1,Math.min(1,x));

function bytes(url){
 if(!sources.has(url)){
  const read=(async()=>{
   if(!window.electronAPI?.foilSource||!/^ygo-data:/.test(url))return {image:await (await fetch(url)).blob()};
   const data=await window.electronAPI.foilSource(url);
   return {image:new Blob([data.image||data],{type:'image/jpeg'}),field:data.field,ink:data.ink};
  })();
  read.catch(()=>sources.delete(url));
  while(sources.size>=(compact()?10:18))sources.delete(sources.keys().next().value);
  sources.set(url,read);
 }
 return sources.get(url);
}
// Spread nearby uploads over idle slots instead of uploading an entire row
// in the frame it becomes visible. Only consider images already decoded.
const upcoming=new Set();
function thumbnail(item){
 if(item.viewer||item.large||item.pack||item.width>350)return 0;
 return compact()?420:item.width<=288?480:640;
}
let warming=false;
function warmRow(){
 if(warming||!upcoming.size||!worker||document.hidden||quality()==='off')return;
 warming=true;
 requestIdleCallback(()=>{
  try{
   if(pending.size||active.size>=maxInFlight())return;
   const item=upcoming.values().next().value;
   if(!item)return;
   upcoming.delete(item);
   if(!item.near||item.visible||item.busy||!item.key||!live.has(item)||item.canvas.dataset.backend)return;
   // Exactly one initial frame. Continuous updates begin on intersection.
   pending.add(item);
   pump();
  }
  finally{warming=false;if(upcoming.size)setTimeout(warmRow,12);}
 },{timeout:320});
}
function paint(item){
 if(!item.visible||!item.key||quality()==='off')return;
 pending.add(item);
 if(!scheduled){
  scheduled=true;
  queueMicrotask(()=>{scheduled=false;pump()});
 }
}
function recover(renderer,error){
 if(worker!==renderer)return;
 console.warn('Restarting foil renderer',error);
 for(const {target,timer} of active.values()){
  clearTimeout(timer);
  target.busy=false;
  if(target.visible)pending.add(target);
 }
 active.clear();worker=null;renderer.terminate();
 setTimeout(pump,250);
}
function bind(renderer){
 const deliver=async data=>{
  if(data.stage){
   const listener=studioRequests.get(data.stage);
   if(listener)listener(data);else data.bitmap?.close();
   return;
  }
  if(data.device){
   document.documentElement.dataset.renderer=data.device;
   document.documentElement.dataset.textureBudget=String(data.budget);
   batchLimit=data.budget>=256?28:data.budget>=128?18:12;
   window.dispatchEvent(new Event('renderer-ready'));return;
  }
  const job=active.get(data.id);
  if(!job){data.bitmap?.close();return;}
  const {target,request,timer}=job;
  if(data.need&&(target.visible||target.near)&&target.key===request.key){
   try{
    if(textureStats)textureStats.misses++;
    request.blob=await bytes(request.key);
    if(worker===renderer&&active.has(data.id))renderer.postMessage(request);
    return;
   }catch(error){console.warn(error);}
  }
  try{
   if(data.error)console.warn(data.error);
   if(data.bitmap&&(target.visible||target.near)&&target.key===request.key&&quality()!=='off'){
    const c=target.canvas;
    if(c.width!==data.bitmap.width)c.width=data.bitmap.width;
    if(c.height!==data.bitmap.height)c.height=data.bitmap.height;
    const output=target.output??=c.getContext('bitmaprenderer');
    if(output)output.transferFromImageBitmap(data.bitmap);
    else{const ctx=c.getContext('2d');ctx.globalCompositeOperation='copy';ctx.drawImage(data.bitmap,0,0);}
    presented(c);
    if(c.dataset.backend!==data.backend)c.dataset.backend=data.backend;
    if(diagnostics){
     c.dataset.inclination=request.tilt.join(',');
     if(data.backend==='webgl2'){
      textureStats.draws++;textureStats.residentMiB=data.residentMiB;
      if(data.uploaded){textureStats.uploads++;textureStats.bytes+=data.uploaded;}
     }
    }
    if(target.drag)copyDrag(target);
   }
  }finally{
   data.bitmap?.close();clearTimeout(timer);active.delete(data.id);target.busy=false;
  }
 };
 renderer.onmessage=({data})=>{
  if(data.frames)for(const frame of data.frames)deliver(frame);
  else deliver(data);
  if(pending.size)pump();
 };
 renderer.onerror=renderer.onmessageerror=e=>recover(renderer,e.message);
}
function ensureWorker(){
 if(!worker){worker=startRenderer();bind(worker);}
}
// Share the foil worker, command queue and animation clock with the 3D stage.
// At most one frame may be outstanding. Late bitmaps are closed after a skip.
const studioRequests=new Map();
let stageTick=null;
export function animateStage(update){
 stageTick=update;startClock();
 return ()=>{if(stageTick===update)stageTick=null;};
}
export function openingCommand(op,payload={},timeout=3500){
 ensureWorker();
 const renderer=worker,id=++seq;
 if(op==='release'){renderer.postMessage({stage:{op}});return;}
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{studioRequests.delete(id);reject(Error('Opening renderer timeout'));},timeout);
  studioRequests.set(id,data=>{
   clearTimeout(timer);studioRequests.delete(id);
   if(data.error)reject(Error(data.error));else resolve(data.bitmap);
  });
  atlas.then(()=>{
   if(renderer===worker&&studioRequests.has(id))renderer.postMessage({stage:{...payload,op,id}});
  });
 });
}
if(window.electronAPI?.foilAtlas)requestIdleCallback(()=>{
 if(!document.hidden&&quality()!=='off')ensureWorker();
},{timeout:1300});
function pump(){
 if(!pending.size||active.size>=maxInFlight())return;
 ensureWorker();
 const renderer=worker,batch=[];
 for(const focus of [true,false]){
  for(const item of pending){
   if(active.size>=maxInFlight())break;
   if(item.busy||Boolean(item.priority)!==focus)continue;
   pending.delete(item);
   if(!(item.visible||item.near)||!item.key||quality()==='off')continue;
   const width=item.width,request={compact:compact(),reduced:thumbnail(item),id:++seq,seed:item.seed,key:item.key,rarity:item.rarity,layout:item.layout,width,height:Math.round(width*1185/813),tilt:lighting(item)};
   item.busy=true;
   active.set(seq,{target:item,request,timer:setTimeout(()=>recover(renderer,'Timeout'),15000)});
   batch.push(request);
  }
 }
 if(batch.length)atlas.then(()=>{
  if(worker===renderer)renderer.postMessage({batch:batch.sort((a,b)=>a.width-b.width)});
 }).catch(e=>recover(renderer,e));
}
function copyDrag(t){
 const c=t.drag;
 if(c.width!==t.canvas.width||c.height!==t.canvas.height){c.width=t.canvas.width;c.height=t.canvas.height;}
 const ctx=c.getContext('2d');
 ctx.drawImage(t.img,0,0,c.width,c.height);ctx.drawImage(t.canvas,0,0);
}
export function attachDrag(element){
 const t=[...live].find(i=>element.contains(i.canvas)&&i.canvas.dataset.backend&&quality()!=='off');
 if(!t)return null;
 const c=document.createElement('canvas');t.drag=c;copyDrag(t);
 c.light=(x,y)=>move(t,clamp(x),clamp(y));
 c.release=()=>{t.drag=null;move(t,0,0);};
 return c;
}
function tiltTransform(x,y){
 return (x||y)&&!reduce.matches&&quality()!=='off'?
  'perspective(950px) rotateY('+x*7+'deg) rotateX('+(-y*7)+'deg)':'';
}
function coordinates(img,e){
 const r=img.getBoundingClientRect();
 return r.width&&r.height?[clamp(2*(e.clientX-r.left)/r.width-1),clamp(2*(e.clientY-r.top)/r.height-1)]:[0,0];
}
// Each product dialog has its own pair. Remember a movement that arrived
// before React mounted the new preview, including on uncoated prints.
const previews=new WeakMap();
export function printMotion(e){
 const img=e.currentTarget,scope=img.closest('.pack-pool-popover');
 if(!scope||(restoring&&e.isTrusted&&e.type!=='pointerleave'))return;
 const [x,y]=e.type==='pointerleave'?[0,0]:coordinates(img,e);
 const pair=previews.get(scope)||{};
 if(!pair.panel?.isConnected)pair.panel=scope.querySelector('.pool-preview');
 Object.assign(pair,{x,y,source:img});
 previews.set(scope,pair);
 pair.panel?.style.setProperty('--print-pose',tiltTransform(x,y)||'none');
 if(pair.large)move(pair.large,x,y);
}
function move(t,x,y){
 const tilt=[x,y].map(v=>Math.round(v*90)/90);
 for(const other of live){
  if(other!==t&&(!t.uid||other.uid!==t.uid))continue;
  if(other.tilt[0]===tilt[0]&&other.tilt[1]===tilt[1])continue;
  other.tilt=tilt;other.priority=Boolean(x||y)||other.large;
  if(other.pack)other.hover=Boolean(x||y);
  const transform=quality()==='high'&&!other.viewer&&!other.drag&&other.large&&other.priority?tiltTransform(x,y):'';
  other.canvas.style.transform=other.img.style.transform=transform;
  paint(other);
 }
}
export default function Foil({card,rarity,src}){
 const ref=useRef(null);
 const layout=geometry(card);
 useEffect(()=>{
  const canvas=ref.current,img=canvas.previousElementSibling,host=img.parentElement;
  const large=host.classList.contains('tooltip-card-preview-external'),pack=host.classList.contains('pool-preview');
  const viewer=host.classList.contains('rg-front');
  const t={viewer,pack,seed:seedFor(card),canvas,img,layout,rarity,uid:card.uid,large,priority:large,visible:false,tilt:[0,0]};
  live.add(t);
  const scope=pack&&host.closest('.pack-pool-popover');
  if(scope){
   const pair=previews.get(scope)||{};
   pair.large=t;pair.panel=host;previews.set(scope,pair);
   if(pair.source?.isConnected)move(t,pair.x,pair.y);
  }
  const fit=()=>{
   if(!t.visible&&!t.near){t.sizeKey=null;return;}
   if(!img.complete||!img.naturalWidth||!img.offsetWidth)return;
   const width=img.clientWidth,height=img.clientHeight;
   const signature=[img.currentSrc||img.src,width,height,img.offsetLeft,img.offsetTop,img.naturalWidth,img.naturalHeight,window.devicePixelRatio,quality(),compact()].join('|');
   if(t.sizeKey===signature){
    if(t.near&&!t.visible){upcoming.add(t);warmRow();}
    else if(t.visible&&!canvas.dataset.backend)paint(t);
    return;
   }
   t.sizeKey=signature;
   if(t.key&&t.key!==(img.currentSrc||img.src))delete canvas.dataset.backend;
   const w=Math.min(width,height*img.naturalWidth/img.naturalHeight),h=w*img.naturalHeight/img.naturalWidth;
   const fill=getComputedStyle(img).objectFit==='fill';
   const cw=fill?width:w,ch=fill?height:h;
   Object.assign(canvas.style,{left:(img.offsetLeft+img.clientLeft+(width-cw)/2)+'px',top:(img.offsetTop+img.clientTop+(height-ch)/2)+'px',width:cw+'px',height:ch+'px',filter:img.style.filter||'none'});
   const q=quality();
   t.width=Math.max(80,Math.min(viewer?1120:large||pack?650:compact()?260:340,Math.round(cw*Math.min(2,window.devicePixelRatio)*(compact()&&!viewer?.96:1)*(q==='low'?.72:q==='medium'?.95:1.18))));
   t.key=img.currentSrc||img.src;paint(t);
   if(t.near&&!t.visible){upcoming.add(t);warmRow();}
  };
  const observer=new IntersectionObserver(([entry])=>{
   t.visible=entry.isIntersecting;
   if(t.visible){visible.add(t);upcoming.delete(t);
    if(!t.sizeKey||!t.key||t.key!==(img.currentSrc||img.src))fit();
    else if(!canvas.dataset.backend)paint(t);
    startClock();}else{visible.delete(t);pending.delete(t);}
  });
  const gallery=host.closest('.rg-scroll');
  const ahead=gallery&&new IntersectionObserver(([entry])=>{
   t.near=entry.isIntersecting;
   if(t.near&&!t.visible&&img.complete&&img.naturalWidth)fit();else upcoming.delete(t);
  },{root:gallery,rootMargin:compact()?'1050px 0px':'1950px 0px'});
  ahead?.observe(img);
  const resize=new ResizeObserver(fit);
  const target=viewer?host.parentElement:host;
  const motion=e=>{
   if((restoring&&e.isTrusted)||!document.hasFocus()||t.drag||quality()==='off'||viewer&&target.classList.contains('held'))return;
   t.hover=true;
   move(t,...coordinates(img,e));
  };
  const reset=()=>{if(restoring||document.hidden||!document.hasFocus())return;t.hover=false;if(!t.drag&&(!viewer||!target.classList.contains('held')))move(t,0,0);};
  const orient=e=>{if(viewer)move(t,...e.detail);};
  host.addEventListener('orient',orient);
  const syncStyle=new MutationObserver(()=>{canvas.style.filter=img.style.filter||'none';});
  syncStyle.observe(img,{attributes:true,attributeFilter:['style']});
  observer.observe(img);resize.observe(img);resize.observe(host);
  img.addEventListener('load',fit);target.addEventListener('pointermove',motion);target.addEventListener('pointerleave',reset);
  window.addEventListener('appearance',fit);
  return ()=>{
   if(scope&&previews.get(scope)?.large===t)delete previews.get(scope).large;
   host.removeEventListener('orient',orient);
   ahead?.disconnect();upcoming.delete(t);t.near=false;
   syncStyle.disconnect();observer.disconnect();resize.disconnect();live.delete(t);visible.delete(t);pending.delete(t);t.visible=false;
   img.style.transform='';img.removeEventListener('load',fit);target.removeEventListener('pointermove',motion);target.removeEventListener('pointerleave',reset);
   window.removeEventListener('appearance',fit);
  };
 },[src,card.uid,card.pulledSetCode,rarity,...layout]);
 return <canvas aria-hidden="true" ref={ref} data-material={rarity} className="material-face"/>;
}

function lighting(t){
 const phase=clock*(.63+.18*t.seed)+t.seed*24;
 if(reduce.matches)return t.tilt;
 const position=t.manual??=[0,0];
 const elapsed=performance.now()-resumed;
 const alpha=t.viewer&&t.img.closest(".held") ? .9 : .32*Math.min(1,Math.max(0,(elapsed-180)/260));
 for(let i=0;i<2;i++)position[i]+=alpha*(t.tilt[i]-position[i]);
 return [.61*position[0]+.39*Math.sin(phase),.61*position[1]+.39*Math.cos(phase*.83)];
}
// Portal changes, not animation frames, invalidate overlay lookup.
let overlay,dirty=true;
const layers='.rg-view,.pack-pool-popover,.rg-catalog,.opening-room';
new MutationObserver(records=>{
 if(dirty)return;
 for(const r of records)for(const n of [...r.addedNodes,...r.removedNodes]){
  if(n.nodeType===1&&(n.matches(layers)||n.firstElementChild&&n.querySelector(layers))){dirty=true;return;}
 }
}).observe(document.body,{childList:true,subtree:true});
function activeOverlay(){
 if(dirty){
  overlay=document.querySelector('.rg-view')||document.querySelector('.opening-room')||document.querySelector('.pack-pool-popover')||document.querySelector('.rg-catalog');
  dirty=false;
 }
 return overlay;
}
let clock=0,lastTick=performance.now();
document.addEventListener('visibilitychange',()=>{lastTick=performance.now()});
let raf;
function startClock(){if(!raf&&(visible.size||stageTick)&&!document.hidden)raf=requestAnimationFrame(tick);}
document.addEventListener('visibilitychange',startClock);
window.addEventListener('focus',startClock);
window.addEventListener('appearance',startClock);
reduce.addEventListener('change',startClock);
function tick(now){
 raf=null;
 const dt=Math.max(0,Math.min(60,now-lastTick));
 lastTick=now;
 if(document.hidden)return;
 if(stageTick){stageTick(now);startClock();}
 if(!document.hasFocus()||quality()==='off'||reduce.matches)return;
 clock+=dt/1000;
 const overlay=activeOverlay();
 // While scrolling, reserve time for newly visible textures and Chromium's
 // compositor. Hover and rotation always take the high-frequency path.
 const interval=quality()==='low'?32:compact()||now<scrollUntil?24:16;
 for(const t of visible){
  if(!t.width||t.busy||overlay&&!overlay.contains(t.canvas))continue;
  const priority=t.viewer||t.hover||t.drag;
  if(now-(t.lastIdle||0)<(t.canvas.dataset.backend==='cpu'?110:priority?15:interval))continue;
  t.lastIdle=now;t.priority=priority;
  paint(t);
 }
 startClock();
}
