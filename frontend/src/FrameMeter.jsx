import React,{useEffect,useRef,useState} from 'react';
const key='veylpack.fps';
const selected=()=>localStorage.getItem(key)==='1';
// Each canvas can receive several worker messages between UI frames. Count
// at most one delivered frame per print per animation frame.
let recent;
export function presented(canvas){
 if(recent)recent.add(canvas);
}
export function MeterSwitch(){
 const [active,set]=useState(selected);
 const [gpu,adapter]=useState('');
 useEffect(()=>{
  const read=()=>adapter(document.documentElement.dataset.renderer||'');
  read();
  window.addEventListener('renderer-ready',read);
  return ()=>window.removeEventListener('renderer-ready',read);
 },[]);
 return <div className="fps-settings">
  <button type="button" aria-checked={active} role="switch" onClick={()=>{
   localStorage.setItem(key,active?'0':'1');set(!active);
   window.dispatchEvent(new Event('fps-toggle'));
  }}><span>FPS</span><i/></button>
  <small title={gpu}>{gpu.replace(/^ANGLE \([^,]+, /,'').split(/ Direct3D| Vulkan|, /)[0]||'GPU · Auto'}</small>
 </div>;
}
export default function FrameMeter(){
 const ref=useRef();
 const [active,set]=useState(selected);
 useEffect(()=>{
  const toggle=()=>set(selected());
  window.addEventListener('fps-toggle',toggle);
  return ()=>window.removeEventListener('fps-toggle',toggle);
 },[]);
 useEffect(()=>{
  if(!active)return;
  let id,start,frames=0,avg=0,foil=0;
  recent=new Set();
  const counts=new Map();
  function tick(now){
   for(const c of recent)counts.set(c,(counts.get(c)||0)+1);
   recent.clear();
   if(!start||now-start>2500){frames=0;start=now;counts.clear();}
   else if(++frames&&now-start>=650){
    const sample=1000*frames/(now-start);
    avg=avg?avg*.55+sample*.45:sample;
    // Median avoids a single hovered print masking slow surrounding cards.
    const values=[...counts.values()].sort((a,b)=>a-b);
    const rate=(values[Math.floor(values.length/2)]||0)*1000/(now-start);
    foil=!rate?0:foil?foil*.55+rate*.45:rate;
    ref.current.textContent=Math.round(avg)+' FPS'+(foil?'  ·  ✧ '+Math.round(foil):'');
    counts.clear();
    start=now;frames=0;
   }
   id=requestAnimationFrame(tick);
  }
  id=requestAnimationFrame(tick);
  return ()=>{recent=null;cancelAnimationFrame(id);};
 },[active]);
 return active?<output aria-hidden="true" ref={ref} className="frame-meter">… FPS</output>:null;
}
