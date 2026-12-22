import {useEffect} from 'react';

// Only the hovered copy escapes the grid clip. The actual controls always
// receive pointer events. Scrolling restores normal grid clipping synchronously.
export function useHoverBadges(){useEffect(()=>{
 const shell=document.querySelector('.app-shell');
 let card,layer,copies=[],frame,point,timer,scrolling=false,until=0;
 const used=new MutationObserver(()=>{if(card)track()});
 const clear=()=>{
  used.disconnect();
  cancelAnimationFrame(frame);
  card?.classList.remove('badges-elevated');
  layer?.remove();card=layer=null;copies=[];
 };
 const paint=()=>{
  if(!card?.isConnected||document.body.classList.contains('dragging-cards'))return clear();
  const space=card.closest('.deck-section').getBoundingClientRect();
  const rects=copies.map(({source})=>source.getBoundingClientRect());
  layer.style.filter=card.querySelector('.card-art-layer[data-used=true]')?'grayscale(1) brightness(.53)':'none';
  layer.style.clipPath='inset('+Math.max(0,space.top)+'px 0px '+Math.max(0,innerHeight-space.bottom)+'px 0px)';
  copies.forEach(({copy,font,width},i)=>{
   const r=rects[i];
   Object.assign(copy.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',fontSize:(font*r.width/width)+'px'});
  });
  if(performance.now()<until)frame=requestAnimationFrame(paint);
 };
 const track=()=>{
  cancelAnimationFrame(frame);until=performance.now()+360;paint();
 };
 const inspect=target=>{
  const next=target?.closest?.('.pool-scroll .card-cell');
  if(scrolling||!next||!shell.classList.contains('section-main')||document.body.classList.contains('dragging-cards'))return clear();
  if(next===card)return;
  clear();
  const badges=[...next.querySelectorAll('.banlist-badge-img,.rarity-badge')];
  if(!badges.length)return;
  card=next;
  used.observe(next,{subtree:true,attributes:true,attributeFilter:['data-used']});
  layer=document.createElement('div');
  layer.className='hover-badge-layer';
  layer.style.setProperty('z-index','800','important');
  layer.setAttribute('aria-hidden','true');
  copies=badges.map(source=>{
   const copy=source.cloneNode(true),css=getComputedStyle(source);
   copy.className='hover-badge-copy';copy.removeAttribute('style');
   for(const key of ['color','background','border','borderRadius','boxShadow','fontFamily','fontWeight','display','alignItems','justifyContent','objectFit','filter'])copy.style[key]=css[key];
   Object.assign(copy.style,{position:'fixed',margin:'0',padding:'0',visibility:'visible',boxSizing:'border-box'});
   layer.appendChild(copy);
   return {source,copy,font:parseFloat(css.fontSize),width:source.offsetWidth||1};
  });
  document.body.appendChild(layer);card.classList.add('badges-elevated');track();
 };
 const move=e=>{point=[e.clientX,e.clientY];if(!scrolling)inspect(e.target);};
 const restore=()=>{
  scrolling=false;
  if(point&&document.hasFocus())inspect(document.elementFromPoint(...point));
 };
 const scrollingNow=e=>{
  const target=e.detail?.scrollTarget||e.target;
  if(!target.closest?.('.pool-scroll'))return;
  if(!scrolling){scrolling=true;clear();}
  clearTimeout(timer);timer=setTimeout(restore,140);
 };
 const reset=()=>{point=null;clearTimeout(timer);scrolling=false;clear();};
 const leave=e=>{if(!e.relatedTarget)reset();};
 const state=new MutationObserver(()=>{
  if(!shell.classList.contains('section-main')||document.body.classList.contains('dragging-cards'))reset();
  else if(card)track();
 });
 state.observe(shell,{attributes:true,attributeFilter:['class']});
 state.observe(document.body,{attributes:true,attributeFilter:['class']});
 const events=[[document,'pointerover',move],[document,'pointermove',move],[document,'pointerout',leave],
  [document,'scroll',scrollingNow],[document,'wheel',scrollingNow],[document,'scrollbar-interaction',scrollingNow],
  [window,'resize',reset],[window,'blur',reset]];
 for(const [el,type,fn] of events)el.addEventListener(type,fn,{capture:true,passive:true});
 return()=>{state.disconnect();reset();for(const [el,type,fn] of events)el.removeEventListener(type,fn,true);};
},[]);}
