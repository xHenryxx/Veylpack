import {useLayoutEffect,useRef} from 'react';
import {openingCommand} from '../foil/Foil';

// Canvas copies the already decoded catalog image. No image URL is assigned.
const capacity=10;
function mote(){
 const el=document.createElement('span'),canvas=document.createElement('canvas'),mark=document.createElement('b');
 el.className='pack-flight';el.ariaHidden='true';el.append(canvas,mark);
 return {el,canvas,mark,ctx:canvas.getContext('2d')};
}
function welcome(target){
 if(!target?.isConnected||target.disabled)return;
 for(const el of [target,target.querySelector('.open-count')]){
  if(!el)continue;
  el.getAnimations().filter(a=>a.id==='collect').forEach(a=>a.cancel());
  el.animate(el===target?[{scale:'.96',filter:'brightness(1.48)'},{scale:'1.045',offset:.36},{scale:'1'}]:
    [{scale:'1'},{scale:'1.27',offset:.32},{scale:'1'}],{id:'collect',duration:330,easing:'ease-out'});
 }
}
export function useFlights(selected,tiles,total,active){
 const target=useRef(),last=useRef({}),pool=useRef([]);
 useLayoutEffect(()=>{
  const previous=last.current;last.current=selected;
  const button=target.current;
  if(!active||!total||!button){
   for(const p of pool.current){p.animation?.cancel();p.el.remove();}
   return;
  }
  let added=0;
  const samples=[],dest=button.getBoundingClientRect();
  for(const name in selected){
   const count=selected[name]-(previous[name]||0);
   if(count<=0)continue;
   added+=count;
   if(samples.length>=capacity)continue;
   const img=tiles.current.get(name)?.querySelector('img.pack-product-image,.opening-cover');
   if(!img||img.tagName==='IMG'&&!img.naturalWidth)continue;
   const box=img.getBoundingClientRect();
   if(box.bottom<dest.bottom||box.top>innerHeight||box.right<=0||box.left>innerWidth)continue;
   samples.push({img,box,count});
  }
  if(!added)return;
  openingCommand('warm').catch(()=>{});
  if(!samples.length||matchMedia('(prefers-reduced-motion: reduce)').matches){welcome(button);return;}
  if(samples.length===1&&samples[0].count>1){
   const one=samples[0],n=Math.min(one.count,3);
   one.count-=n-1;
   for(let i=1;i<n;i++)samples.unshift({...one,count:1});
  }
  samples.at(-1).count+=added-samples.reduce((n,p)=>n+p.count,0);
  samples.forEach(({box,img,count},index)=>{
   let p=pool.current.find(p=>!p.el.isConnected);
   if(!p){
    if(pool.current.length===capacity){p=pool.current.shift();p.animation.cancel();}
    else p=mote();
    pool.current.push(p);
   }
   const ratio=Math.min(box.width/(img.naturalWidth||box.width),box.height/(img.naturalHeight||box.height));
   const w=Math.max(1,(img.naturalWidth||box.width)*ratio),h=Math.max(1,(img.naturalHeight||box.height)*ratio);
   const x=box.x+(box.width-w)/2,y=box.y+(box.height-h)/2;
   p.canvas.width=Math.round(w*1.35);p.canvas.height=Math.round(h*1.35);
   if(img.naturalWidth)p.ctx.drawImage(img,0,0,p.canvas.width,p.canvas.height);
   else{
    p.ctx.fillStyle='#35305c';p.ctx.fillRect(0,0,p.canvas.width,p.canvas.height);
    p.ctx.fillStyle='#bcffff';p.ctx.font='italic bold '+Math.round(w*.53)+'px serif';p.ctx.textAlign='center';p.ctx.fillText('V',p.canvas.width*.5,p.canvas.height*.6);
   }
   p.mark.textContent=count>1?'×'+count:'';
   Object.assign(p.el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
   document.body.append(p.el);
   const dx=dest.x+(dest.width-w)/2-x,dy=dest.y+(dest.height-h)/2-y;
   const pose=(x,y,z,angle,s)=>'perspective(700px) translate3d('+x+'px,'+y+'px,'+z+'px) rotateZ('+angle+'deg) rotateY('+angle*1.7+'deg) scale('+s+')';
   p.animation=p.el.animate([
    {transform:pose(0,0,0,0,1),opacity:.94},
    {transform:pose(0,-23,48,-7,1),offset:.19,opacity:1},
    {transform:pose(dx*.49,dy*.53-64,55,11,.7),offset:.56,opacity:1},
    {transform:pose(dx,dy,0,24,.095),opacity:0}
   ],{duration:570,delay:index*48,easing:'cubic-bezier(.27,.08,.54,.99)',fill:'both'});
   p.animation.onfinish=()=>{p.el.remove();if(index===samples.length-1)welcome(button);};
  });
 },[selected,total,active,tiles]);
 useLayoutEffect(()=>()=>{for(const p of pool.current){p.animation?.cancel();p.el.remove();}},[]);
 return target;
}
