import React,{useEffect,useRef} from 'react';
import Renderer from './engine.worker.js?worker&inline';
const marksURL=window.electronAPI?.startup?.marks?'ygo-data://media/marks.png':null;
if(marksURL)document.documentElement.style.setProperty('--stamp','url("'+marksURL+'")');
function neutralMarks(){
 const canvas=new OffscreenCanvas(1024,1024),ctx=canvas.getContext('2d');
 ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';
 ctx.font='bold 260px Segoe UI';ctx.fillText('25',256,245);
 ctx.font='bold 180px Segoe UI';ctx.fillText('10000',768,245,500);
 // Original line work for fresh profiles. No proprietary mark is shipped.
 ctx.save();ctx.translate(0,512);
 ctx.strokeStyle='#fff';ctx.lineCap='round';
 for(const [start,count] of [[0,14],[512,7]]){
  const pitch=512/count;
  ctx.lineWidth=pitch*.043;
  for(let col=0;col<count;col++){
   const x=start+col*pitch;
   ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,512);ctx.stroke();
   for(let j=0;j<20;j++){
    const y=j*pitch*.73;
    const px=x+pitch*.5,py=y+pitch*.38;
    ctx.beginPath();
    switch((j*7+col*13+(j%3)*col)%5){
     case 0:ctx.ellipse(px,py,pitch*.3,pitch*.12,0,0,Math.PI*2);ctx.moveTo(px,py);ctx.arc(px,py,pitch*.083,0,Math.PI*2);break;
     case 1:ctx.moveTo(px,py-pitch*.22);ctx.lineTo(px,py+pitch*.24);ctx.moveTo(px-pitch*.23,py);ctx.lineTo(px+pitch*.23,py);ctx.moveTo(px,py);ctx.arc(px,py-pitch*.18,pitch*.096,0,Math.PI*2);break;
     case 2:ctx.moveTo(px-pitch*.34,py);ctx.quadraticCurveTo(px,py-pitch*.34,px+pitch*.3,py);ctx.lineTo(px-pitch*.18,py+pitch*.19);break;
     case 3:ctx.rect(px-pitch*.27,py-pitch*.12,pitch*.54,pitch*.24);break;
     default:ctx.moveTo(px-pitch*.25,py-pitch*.13);ctx.lineTo(px,py+pitch*.15);ctx.lineTo(px+pitch*.25,py-pitch*.13);
    }
    ctx.stroke();
   }
  }
 }
 ctx.restore();
 return canvas.transferToImageBitmap();
}
import {geometry,profiles,seedFor} from './materials';
import './foil.css';

let atlas;
function startRenderer(){
 const renderer=new Renderer();
 // A bitmap decoded from an image on ygo-data: is tainted in the file: document.
 // Decode the bounded, fixed IPC payload locally to make the transfer origin-clean.
 atlas=(async()=>{
   if(marksURL)try{
     const bytes=await window.electronAPI.foilAtlas();
     const m=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
     renderer.postMessage({marks:m},[m]);return;
   }catch(error){console.warn('Using built-in foil pattern',error);}
   const m=neutralMarks();
   renderer.postMessage({marks:m},[m]);
 })();
 return renderer;
}
let worker,active,seq=0,scheduled=false;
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

async function bytes(url){
 if(sources.has(url))return sources.get(url);
 const blob=window.electronAPI?.foilSource && /^(file:|ygo-data:)/.test(url)
   ? new Blob([await window.electronAPI.foilSource(url)])
   : await (await fetch(url)).blob();
 if(!blob.size)throw Error('Missing foil source');
 while(sources.size>=(compact()?16:32))sources.delete(sources.keys().next().value);
 sources.set(url,blob);return blob;
}
function paint(item){
 if(!item.visible||!item.key||quality()==='off')return;
 pending.add(item);
 if(!active&&!scheduled){
  scheduled=true;requestAnimationFrame(()=>{scheduled=false;pump()});
 }
}
let timeout;
function recover(renderer,error){
 if(worker!==renderer)return;
 clearTimeout(timeout);
 console.warn('Restarting foil renderer',error);
 const target=active?.target;
 active=null;worker=null;renderer.terminate();
 if(target?.visible)pending.add(target);
 setTimeout(pump,250);
}
function pump(){
 if(active||!pending.size)return;
 const item=[...pending].find(x=>x.priority)||pending.values().next().value;
 pending.delete(item);
 if(!worker){
  worker=startRenderer();
  const renderer=worker;
  worker.onmessage=async({data})=>{
   const job=active;
   if(!job||data.id!==job.id){data.bitmap?.close();return;}
   const {target,request}=job;
   if(data.need&&target.visible&&target.key===request.key){
    try{
     request.blob=await bytes(request.key);
     if(worker===renderer&&active===job)renderer.postMessage(request);return;
    }catch(error){console.warn(error);}
   }
   if(active!==job)return;
   try{
   if(data.error)console.warn(data.error);
   if(data.bitmap){
    if(target.visible&&target.key===request.key&&quality()!=='off'){
     const c=target.canvas;
     if(c.width!==data.bitmap.width)c.width=data.bitmap.width;
     if(c.height!==data.bitmap.height)c.height=data.bitmap.height;
     const output=c.getContext('bitmaprenderer');
     if(output)output.transferFromImageBitmap(data.bitmap);
     else{const ctx=c.getContext('2d');ctx.globalCompositeOperation='copy';ctx.drawImage(data.bitmap,0,0);}
     c.dataset.backend=data.backend;
     c.dataset.inclination=request.tilt.join(',');
     if(target.drag)copyDrag(target);
    }
    data.bitmap.close();
   }
   }finally{clearTimeout(timeout);active=null;pump();}
  };
  worker.onerror=worker.onmessageerror=e=>recover(renderer,e.message);
 }
 const width=item.width,request={compact:compact(),id:++seq,seed:item.seed,key:item.key,rarity:item.rarity,layout:item.layout,width,height:Math.round(width*1185/813),tilt:lighting(item)};
 active={id:seq,target:item,request};
 const renderer=worker;
 timeout=setTimeout(()=>recover(renderer,'Timeout'),15000);
 atlas.then(()=>{if(worker===renderer)renderer.postMessage(request);}).catch(e=>recover(renderer,e));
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
function move(t,x,y){
 const tilt=[x,y].map(v=>Math.round(v*90)/90);
 for(const other of live){
  if(other!==t&&(!t.uid||other.uid!==t.uid))continue;
  if(other.tilt[0]===tilt[0]&&other.tilt[1]===tilt[1])continue;
  other.tilt=tilt;other.priority=Boolean(x||y)||other.large;
  const transform=quality()==='high'&&!other.viewer&&!other.drag&&other.large&&other.priority&&(x||y)?
    'perspective(950px) rotateY('+x*7+'deg) rotateX('+(-y*7)+'deg)':'';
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
  const t={viewer,seed:seedFor(card),canvas,img,layout,rarity,uid:card.uid,large,priority:large,visible:false,tilt:[0,0]};
  live.add(t);
  const fit=()=>{
   if(!img.complete||!img.naturalWidth||!img.offsetWidth)return;
   const width=img.clientWidth,height=img.clientHeight;
   const w=Math.min(width,height*img.naturalWidth/img.naturalHeight),h=w*img.naturalHeight/img.naturalWidth;
   const fill=getComputedStyle(img).objectFit==='fill';
   const cw=fill?width:w,ch=fill?height:h;
   Object.assign(canvas.style,{left:(img.offsetLeft+img.clientLeft+(width-cw)/2)+'px',top:(img.offsetTop+img.clientTop+(height-ch)/2)+'px',width:cw+'px',height:ch+'px',filter:img.style.filter||'none'});
   const q=quality();
   t.width=Math.max(80,Math.min(viewer?1120:large||pack?650:compact()?260:340,Math.round(cw*Math.min(2,window.devicePixelRatio)*(compact()&&!viewer?.96:1)*(q==='low'?.72:q==='medium'?.95:1.18))));
   t.key=img.currentSrc||img.src;paint(t);
  };
  const observer=new IntersectionObserver(([entry])=>{
   t.visible=entry.isIntersecting;
   if(t.visible)fit();else pending.delete(t);
  });
  const resize=new ResizeObserver(fit);
  const target=viewer?host.parentElement:host;
  const motion=e=>{
   if((restoring&&e.isTrusted)||!document.hasFocus()||t.drag||quality()==='off'||viewer&&target.classList.contains('held'))return;
   t.hover=true;
   const r=img.getBoundingClientRect();
   if(!r.width||!r.height)return;
   move(t,clamp(2*(e.clientX-r.left)/r.width-1),clamp(2*(e.clientY-r.top)/r.height-1));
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
   host.removeEventListener('orient',orient);
   syncStyle.disconnect();observer.disconnect();resize.disconnect();live.delete(t);pending.delete(t);
   img.style.transform='';img.removeEventListener('load',fit);target.removeEventListener('pointermove',motion);target.removeEventListener('pointerleave',reset);
   window.removeEventListener('appearance',fit);
  };
 },[src,card.uid,card.pulledSetCode,rarity,...layout]);
 return <canvas aria-hidden="true" ref={ref} data-material={rarity} className="material-face"/>;
}

function lighting(t){
 const phase=clock*(.63+.18*t.seed)+t.seed*24;
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return t.tilt;
 const position=t.manual??=[0,0];
 const elapsed=performance.now()-resumed;
 const alpha=t.viewer&&t.img.closest(".held") ? .9 : .32*Math.min(1,Math.max(0,(elapsed-180)/260));
 for(let i=0;i<2;i++)position[i]+=alpha*(t.tilt[i]-position[i]);
 return [.61*position[0]+.39*Math.sin(phase),.61*position[1]+.39*Math.cos(phase*.83)];
}
let clock=0,lastTick=performance.now();
document.addEventListener('visibilitychange',()=>{lastTick=performance.now()});
setInterval(()=>{
 const now=performance.now(),dt=Math.min(80,now-lastTick);
 lastTick=now;
 if(document.hidden||!document.hasFocus()||quality()==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 clock+=dt/1000;
 const overlay=document.querySelector('.rg-view')||document.querySelector('.rg-catalog');
 for(const t of live){
  if(!t.visible||!t.width||overlay&&!overlay.contains(t.canvas)||t.img.checkVisibility?.({visibilityProperty:true})===false)continue;
  if((quality()==='low'||t.canvas.dataset.backend==='cpu')&&performance.now()-(t.lastIdle||0)<230)continue;
  if(compact()&&!t.viewer&&!t.hover&&now-(t.lastIdle||0)<90)continue;
  t.lastIdle=now;
  t.priority=t.viewer||t.hover||t.drag;
  paint(t);
 }
},48);
