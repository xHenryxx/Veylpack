import React,{useEffect,useRef,useState} from 'react';
import {animateStage,openingCommand} from '../foil/Foil';
import {ease} from './models.mjs';
import {finish} from '../gallery.mjs';
import LocalizedImage from '../i18n/LocalizedImage';
import {cardText} from '../i18n';
import {getLocalCardImage} from '../offlineYgoData';

const back='ygo-data://media/back.webp';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
// Cache only the current and upcoming casts, never a texture per pull.
function assets(cache,wave){
 const local=(url,fallback)=>{
  if(!cache.has(url)){
   const api=window.electronAPI?.openingSurface;
   const read=async()=>await api?.(url)||fallback&&await api?.(fallback)||null;
   cache.set(url,read().catch(()=>null));
   if(cache.size>10)cache.delete(cache.keys().next().value);
  }
  return cache.get(url);
 };
 return Promise.all([{art:back},...wave.lanes].map(async l=>{
  const key=l.art||l.cover;
  return {key,bytes:await local(key,l.cover),face:l.art?l.spec?.face:null};
 }));
}
const describe=lane=>({kind:lane.spec.kind,cards:lane.last-lane.first,gold:lane.spec.gilded,inserts:lane.spec.inserts});
export function timeline(plan){
 const shots=[];
 for(const wave of plan.waves){
  if(wave.display)shots.push({...wave,lanes:[wave.lanes[0]],length:1470});
  shots.push({...wave,display:0,length:plan.count>12?1840:plan.count>4?2150:
    wave.lanes.some(l=>!['booster','digital'].includes(l.spec.kind))?2950:2520});
 }
 return shots;
}
function Lite({lane,display}){
 const kind=display?'display':lane.spec.kind;
 const texture={backgroundImage:lane.cover?'url("'+lane.cover+'")':'var(--pack-light)'};
 return <div className={'lite-pack lite-'+kind}>
  <i style={texture}/><span><b/><b/><b/></span><em style={texture}/><strong style={texture}/>
 </div>;
}
function Traces({lanes,cards,display,multiple}){
 return <div className="opening-lanes">{lanes.map(lane=><div key={lane.index} className="opening-lane">
  <i className="contact"/>
  <Lite lane={lane} display={display}/>
  {!display&&multiple&&<div className="wave-fan">{cards.slice(lane.first,Math.min(lane.last,lane.first+3)).map((c,i,a)=>
   <div className="wave-print" key={c.uid} style={{'--n':i-(a.length-1)/2}}>
    <LocalizedImage card={c} src={getLocalCardImage(c)} foil={finish(c)} alt={cardText(c)}/>
   </div>)}</div>}
  {lanes.length>1&&<div className="lane-label"><b>{lane.count>1?'×'+lane.count:String(lane.index+1).padStart(2,'0')}</b>
    <span>{lane.product.set_name}</span></div>}
 </div>)}</div>;
}

export default function Studio({shots,step,next,speed,cards}){
 const stage=useRef(),cache=useRef(new Map()),advance=useRef(next);
 const totalFrames=useRef(0);
 advance.current=next;
 const [lite,setLite]=useState(false);
 const shot=shots[step],lanes=shot.lanes,display=shot.display;
 useEffect(()=>()=>{cache.current.clear();openingCommand('release');},[]);
 useEffect(()=>{
  let stopped=false,clock=0,previous=0,busy=false,frames=0,ready=false,software=false,under=0;
  const canvas=stage.current,host=canvas.parentElement;
  const config=lanes.map(describe);
  let width,height,scale;
  const cheap=(+document.documentElement.dataset.textureBudget||128)<185||/SwiftShader|Intel|llvmpipe/.test(document.documentElement.dataset.renderer)
    ||['low','off'].includes(document.documentElement.dataset.graphics);
  function resize(){
   const w=host.clientWidth,h=host.clientHeight;
   scale=Math.min(devicePixelRatio,Math.sqrt((cheap?590000:1580000)/Math.max(w*h,1)));
   width=Math.max(2,Math.round(w*scale));height=Math.max(2,Math.round(h*scale));
  }
  const ro=new ResizeObserver(resize);ro.observe(host);resize();
  const fallback=error=>{
   if(stopped)return;
   console.warn('Using compositor opening',error);
   setLite(true);software=true;busy=false;ready=true;canvas.dataset.backend='compositor';
  };
  canvas.style.opacity='0';canvas.dataset.frames=totalFrames.current;delete canvas.dataset.backend;
  host.style.setProperty('--fan',0);host.style.setProperty('--arc',0);
  const timeout=setTimeout(()=>fallback('Texture timeout'),3600);
  const start=async()=>{
   try{
    const surfaces=await assets(cache.current,shot);
    if(stopped||software)return;
    await openingCommand('load',{surfaces});
    if(stopped||software)return;
    ready=true;setLite(false);
    if(shots[step+1])assets(cache.current,shots[step+1]);
   }catch(e){fallback(e);}finally{clearTimeout(timeout);}
  };
  start();
  const output=canvas.getContext('bitmaprenderer');
  const multiple=shots.length>1&&!display;
  const cancel=animateStage(now=>{
   if(stopped||!ready||busy)return;
   const delta=previous?Math.min(now-previous,80):0;
   previous=now;
   clock+=delta*speed.current;
   const t=reduced.matches?1:Math.min(1,clock/shot.length);
   if(t>=1){
    stopped=true;
    advance.current();return;
   }
   const progress=Math.min(1,t/(multiple?.81:1));
   const fan=multiple?ease(t,.675,.83)*(1-ease(t,.935,1)):0;
   const opacity=ease(t,0,.085)*(multiple?1-ease(t,.689,.81):display?1-ease(t,.85,1):1);
   host.style.setProperty('--fan',fan);
   host.style.setProperty('--arc',progress);
   host.style.setProperty('--glow',Math.sin(Math.PI*ease(progress,.265,.72)));
   host.style.setProperty('--presence',opacity);
   host.style.setProperty('--reveal',ease(progress,.405,.79));
   host.style.setProperty('--lift',ease(progress,.19,.51));
   host.style.setProperty('--sweep',(step+t)/shots.length);
   if(software)return;
   if(!output){fallback('No bitmap output');return;}
   if(multiple&&progress===1){canvas.style.opacity=0;return;}
   // Backpressure and a single resolution step. The timeline follows elapsed
   // time instead of a fixed number of frames on slow devices.
   if(delta>31&&++under===6){
    width=Math.round(width*.76);height=Math.round(height*.76);
   }
   busy=true;
   openingCommand('frame',{progress,lanes:config,width,height,display,low:cheap||under>=6},1500)
    .then(bitmap=>{
     if(stopped||software){bitmap.close();return;}
     if(canvas.width!==width||canvas.height!==height){canvas.width=bitmap.width;canvas.height=bitmap.height;}
     output.transferFromImageBitmap(bitmap);
     canvas.style.opacity=opacity;
     frames++;canvas.dataset.frames=++totalFrames.current;
     if(frames===1)canvas.dataset.backend='webgl2';
    }).catch(fallback).finally(()=>{busy=false;});
  });
  return ()=>{stopped=true;clearTimeout(timeout);ro.disconnect();cancel();};
 },[shots,step,speed]);
 return <section className={'opening-studio'+(lite?' is-lite':'')} aria-hidden="true">
  <div className="studio-light"/><div className="stage-ring"/><div className="stage-orbit"/>
  <canvas ref={stage} className="opening-stage"/>
  <Traces key={step} display={display} lanes={lanes} cards={cards} multiple={shots.length>1}/>
  <div className="opening-track"><i/></div>
 </section>;
}
