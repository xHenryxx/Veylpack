import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {cardText,t,term,locale} from '../i18n';
import LocalizedImage from '../i18n/LocalizedImage';
import {Viewer} from '../Gallery.jsx';
import {finish,displayMeta} from '../gallery.mjs';
import {getLocalCardImage} from '../offlineYgoData';
import {drawAt} from './plan.mjs';
import Studio,{timeline} from './Studio';
import './opening.css';

const number=n=>n.toLocaleString(locale());
function Stepper({label,value,max,onChange}){
 return <div className="opening-step">
  <button type="button" aria-label={label+' −'} disabled={!value} onClick={()=>onChange(value-1)}>‹</button>
  <span>{label} {max<=12?<b>{number(value+1)}</b>:<input type="number" key={value} min={1} max={max} aria-label={label}
    defaultValue={value+1} style={{width:(String(max).length+2.3)+'ch'}}
    onFocus={e=>e.target.select()} onKeyDown={e=>{if(e.key==='Enter')e.target.blur();}}
    onBlur={e=>{const n=Math.min(max,Math.max(1,Math.trunc(e.target.valueAsNumber)||value+1));e.target.value=n;onChange(n-1);}}/>} / {number(max)}</span>
  <button type="button" aria-label={label+' +'} disabled={value===max-1} onClick={()=>onChange(value+1)}>›</button>
 </div>;
}
function Results({cards,draw,page,inspect,instant,speed}){
 const start=draw.first+page*10,row=cards.slice(start,Math.min(start+10,draw.last));
 const columns=row.length<=5?row.length:Math.ceil(row.length/2);
 const grid=useRef();
 useLayoutEffect(()=>{
  if(instant)return;
  // Match the projected fan of backs and deal from it into the final slots.
  const element=grid.current;
  const items=Array.from(element.children);
  const height=element.parentElement.clientHeight;
  const w=Math.min(height*.38,element.parentElement.clientWidth*.32);
  const offsets=items.map((item,i)=>{
   const k=i-(items.length-1)/2;
   return [element.clientWidth/2-item.offsetLeft-item.offsetWidth/2+w*.068*k,
    element.clientHeight/2-item.offsetTop-item.offsetWidth*.73,w/item.offsetWidth];
  });
  items.forEach((item,i)=>{
   const [x,y,scale]=offsets[i];
   item.style.setProperty('--from-x',x+'px');
   item.style.setProperty('--from-y',y+'px');
   item.style.setProperty('--from-scale',scale);
  });
 },[instant]);
 return <section className="opening-results" style={{'--deal-speed':speed,'--cols':columns,'--rows':row.length<=5?1:2}}>
  <div className="stage-ring"/>
  <div ref={grid} className="results-grid">
   {row.map((card,i)=>{
    const rarity=finish(card),order=displayMeta(rarity).order;
    const highlight=order>=15||rarity==='MD UR';
    const rank=order>=24?'#f1a4ff':highlight?'#ffd77f':order>4?'#6de9ef':'#bac5ea';
    return <button key={card.uid} className={'reveal-card'+(highlight?' reveal-star':'')}
     style={{'--delay':i*45/speed+'ms','--hue':rank,'--angle':(i-(row.length-1)/2)*3+'deg'}}
     title={cardText(card)+' · '+term(rarity)} onClick={()=>inspect(card)} onContextMenu={e=>{e.preventDefault();inspect(card)}}>
     <span className="reveal-body"><span className="reveal-front">
      <LocalizedImage card={card} foil={rarity} src={getLocalCardImage(card)} alt={cardText(card)} draggable={false}/>
     </span><span className="reveal-back"/></span>
     <span className="opening-rarity"><b>{displayMeta(rarity).short}</b>{term(rarity)}</span>
    </button>;
   })}
  </div>
 </section>;
}
export default function Opening({batch,close}){
 const {cards,plan}=batch;
 const [step,advance]=useState(0),[index,select]=useState(0),[page,setPage]=useState(0);
 const [instant,setInstant]=useState(false);
 const [view,inspect]=useState(null),[speed,rate]=useState(1);
 const ref=useRef(),velocity=useRef(1);
 const shots=useMemo(()=>timeline(plan),[plan]);
 const shot=shots[step],review=!shot,draw=drawAt(plan,index);
 // Skip includes the final flip. Browsing an existing pull also shows its face immediately.
 const skip=()=>{setInstant(true);advance(shots.length);};
 const browse=i=>{setInstant(true);setPage(i);};
 const go=i=>{select(i);browse(0);};
 const pages=Math.ceil((draw.last-draw.first)/10),multiple=plan.count>1;
 const first=shot?.lanes[0]||draw,product=first.product;
 const mixed=shot?.lanes.some(l=>l.product!==product);
 const title=mixed?t('Prodotti selezionati'):product.set_name;
 const status=review?number(index+1):shot.display?number(first.index+1)+' – '+number(first.index+shot.display):
  number(first.index+1)+(first.index+1===shot.end?'':' – '+number(shot.end));
 const fast=()=>{velocity.current=speed===4?1:speed*2;rate(velocity.current);};
 useLayoutEffect(()=>{
  // The dialog already owns pointer and keyboard navigation. Avoid re-styling
  // every descendant of the full product catalog on entry and exit.
  const root=document.getElementById('root'),focus=document.activeElement;
  ref.current.focus({preventScroll:true});
  root.setAttribute('aria-hidden','true');
  return ()=>{root.removeAttribute('aria-hidden');focus?.focus({preventScroll:true});};
 },[]);
 useEffect(()=>{
  const key=e=>{
   if(view)return;
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();review?close(false):skip();}
   if(e.target instanceof HTMLInputElement)return;
   if(!review&&e.key===' '&&e.target===ref.current){e.preventDefault();fast();}
   if(review&&e.key==='ArrowRight'){
    if(page+1<pages)browse(page+1);else if(index+1<plan.count)go(index+1);
   }
   if(review&&e.key==='ArrowLeft'){
    if(page)browse(page-1);else if(index)go(index-1);
   }
   if(e.key==='Tab'){
    const buttons=ref.current.querySelectorAll('button:not(:disabled),input');
    const a=buttons[0],b=buttons[buttons.length-1];
    if(e.shiftKey&&[a,ref.current].includes(e.target)){e.preventDefault();b?.focus();}
    else if(!e.shiftKey&&e.target===b){e.preventDefault();a?.focus();}
   }
  };
  window.addEventListener('keydown',key,true);
  return ()=>window.removeEventListener('keydown',key,true);
 });
 return createPortal(<div className="opening-room" data-instant={instant||undefined} role="dialog" aria-modal="true" tabIndex="-1" aria-label={title} ref={ref}>
  <header>
   <div className="opening-code"><i/> {mixed?'VEYLPACK':first.spec.market}
    {!mixed&&product.set_code?.length<=10&&<span>{product.set_code}</span>}</div>
   <h2>{title}</h2>
   <div className="opening-tally">{shot?.display?'BOX · ':''}<strong>{status}</strong> / {number(plan.count)}</div>
  </header>
  {review?<Results key={index+'-'+page} cards={cards} draw={draw} page={page} inspect={inspect} speed={speed} instant={instant}/>:
   <Studio shots={shots} step={step} cards={cards} speed={velocity} next={()=>advance(i=>i===step?i+1:i)}/>}
  <footer>
   {review?<><button className="opening-packs" onClick={()=>close(false)}>‹　PACKS</button>
    <div className="opening-navigate">
     {multiple&&<Stepper label={t('Prodotto')} value={index} max={plan.count} onChange={go}/>}
     {pages>1&&<Stepper label={t('Pagina')} value={page} max={pages} onChange={browse}/>}
     <span className="opening-quantity">{number(draw.last-draw.first)} {t('carte')}</span>
    </div>
    <button className="opening-done" onClick={()=>close(true)}>DECK　·　{number(cards.length)}　›</button>
   </>:<>
    <button className="opening-speed" aria-label={t('Velocità')+' '+speed+'×'} onClick={fast}>❯❯　{speed}×</button>
    <span className="opening-instruction">{shot.display?number(shot.display)+' × '+t('Bustina'):t('Sbustamento in corso...')}</span>
    <button className="opening-skip" onClick={skip}>{t('Salta')}　▸│</button>
   </>}
  </footer>
  {view&&<Viewer card={view} close={()=>inspect(null)}/>}
 </div>,document.body);
}
