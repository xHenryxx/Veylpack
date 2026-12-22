import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {cardText,t,locale} from './i18n';
import LocalizedImage from './i18n/LocalizedImage';
import {getLocalCardImage,getLocalProductImage} from './offlineYgoData';
import {categories,indexGallery,matches,finish} from './gallery.mjs';
const back='ygo-data://media/back.webp';
import './Gallery.css';

const reverse=new Image();
reverse.src=back;reverse.decode().catch(()=>{});
const pct=(v,kind='SIM')=>v>0?kind+' · '+v.toLocaleString(locale(),{style:'percent',maximumFractionDigits:Math.max(2,Math.min(10,-Math.floor(Math.log10(v))))}):'N/D';
const previous=new Map();
function pick(row){
 const alternatives=row.cards.filter(c=>c.id!==previous.get(row.name));
 const pool=alternatives.length?alternatives:row.cards;
 const card=pool[Math.floor(Math.random()*pool.length)];
 if(card)previous.set(row.name,card.id);
 return card;
}
function useEscape(close){
 useEffect(()=>{
  function key(e){
   if(e.key==='Escape'){e.stopImmediatePropagation();close()}
  }
  window.addEventListener('keydown',key,true);
  return ()=>window.removeEventListener('keydown',key,true);
 },[close]);
}
function Face({card}){
 return <LocalizedImage card={card} foil={finish(card)} src={getLocalCardImage(card)} alt={cardText(card)} draggable={false}/>;
}
export function Viewer({card,close}){
 const ref=useRef();
 // Artwork browsing is local to this dialog. A variant alone is not evidence
 // that it was printed with the selected set or rarity.
 const arts=useMemo(()=>[...new Set((card.card_images||[]).map(i=>i.id).filter(Number.isSafeInteger))],[card]);
 const [selected,select]=useState(null);
 const [failed,fail]=useState(null);
 const index=Math.max(0,arts.indexOf(selected??card.artId));
 const current=selected==null?card:{...card,artId:selected};
 function step(delta){
  const next=arts[(index+delta+arts.length)%arts.length];
  fail(null);
  select(next);
 }
 useEscape(close);
 React.useLayoutEffect(()=>{
  const el=ref.current,front=el.firstChild;
  let pitch=0,yaw=0;
  let drag,raf;
  function orient(next){

   const [x,y,z,w]=next;
   const nx=2*(x*z-w*y),ny=2*(y*z+w*x),nz=1-2*(x*x+y*y);
   el.style.transform=Math.hypot(x,y,z)<1e-6?'none':'rotate3d('+[x,y,z].join(',')+','+2*Math.acos(Math.min(1,Math.max(-1,w)))+'rad)';
   front.dispatchEvent(new CustomEvent('orient',{detail:[nx,ny]}));
   const gloss=el.lastChild.lastChild;
   gloss.style.transform='translate3d('+nx*34+'%,'+ny*33+'%,0)';
   gloss.style.opacity=String(.57-.22*nz+.11*ny);
  }
  function down(e){
   if(e.button!==0||!e.isPrimary)return;
   e.preventDefault();
   cancelAnimationFrame(raf);el.setPointerCapture(e.pointerId);drag=e;el.classList.add('held');
  }
  function move(e){
   if(!drag||drag.pointerId!==e.pointerId)return;
   const dx=e.clientX-drag.clientX,dy=e.clientY-drag.clientY,len=Math.hypot(dx,dy);
   if(!len)return;
   drag=e;
   yaw+=dx*Math.PI/el.clientWidth;
   pitch-=dy*Math.PI/el.clientWidth;
   apply();
  }
  function apply(){
   const x=pitch/2,y=yaw/2;
   orient([Math.sin(x)*Math.cos(y),Math.cos(x)*Math.sin(y),-Math.sin(x)*Math.sin(y),Math.cos(x)*Math.cos(y)]);
  }
  function up(e){
   // A blur from the button that opened the dialog is not a window blur.
   if(!drag||(e.type==='blur'&&e.target!==window)||(e.pointerId!=null&&e.pointerId!==drag.pointerId))return;
   drag=null;el.classList.remove('held');
   const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
   const start=performance.now(),p=wrap(pitch),y=wrap(yaw);
   function tick(now){
    const f=Math.max(0,1-Math.max(0,now-start)/430)**3;
    pitch=p*f;yaw=y*f;apply();
    if(f)raf=requestAnimationFrame(tick);
   }
   raf=requestAnimationFrame(tick);
  }
  el.onpointerdown=down;
  // Chromium can transfer capture when the dialog settles. Keep tracking until release.
  window.addEventListener('pointermove',move,true);
  const ends=['pointerup','mouseup','pointercancel','blur'];ends.forEach(type=>window.addEventListener(type,up,type!=='blur'));
  return ()=>{el.onpointerdown=null;window.removeEventListener("pointermove",move,true);cancelAnimationFrame(raf);ends.forEach(type=>window.removeEventListener(type,up,type!=='blur'))};
 },[]);
 return createPortal(<div role="dialog" aria-modal="true" className="rg-view" onPointerDown={e=>{if(e.target===e.currentTarget&&e.button===0)close()}} onMouseDown={e=>e.stopPropagation()}>
 <div ref={ref} className="rg-turn"><div className="rg-front" onErrorCapture={e=>{if(e.target instanceof HTMLImageElement && !e.target.dataset.localized)fail(index)}}><Face card={current}/></div><i/><div className="rg-back"><img src={back} alt="" draggable={false}/><i className="back-gloss"/></div></div>
 {arts.length>1&&<div className="rg-arts" role="group" aria-label={t('Illustrazioni della carta')}>
  <button type="button" onClick={()=>step(-1)} aria-label={'← '+t('Illustrazioni della carta')}>‹</button>
  <span aria-live="polite">{t(failed===index?'Immagine non disponibile':'Illustrazioni della carta')} · {index+1} / {arts.length}</span>
  <button type="button" onClick={()=>step(1)} aria-label={t('Illustrazioni della carta')+' →'}>›</button>
 </div>}
 </div>,document.body)
}
function SetGroup({set,open,collapsed,toggle,productInfo}){
 const ref=useRef(),[visible,show]=useState(false);
 useEffect(()=>{
  const io=new IntersectionObserver(([e])=>show(e.isIntersecting),{rootMargin:'250px'});
  let lastWidth;
  const resize=new ResizeObserver(([entry])=>{
   if(!ref.current||lastWidth===entry.contentRect.width)return;
   lastWidth=entry.contentRect.width;
   const w=entry.contentRect.width,cols=Math.max(1,Math.floor((w+12)/132));
   requestAnimationFrame(()=>{if(ref.current)ref.current.style.minHeight=(Math.ceil(set.cards.length/cols)*((w+12-cols*12)/cols*1185/813+12)-12)+'px'});
  });
  resize.observe(ref.current.parentElement);io.observe(ref.current);return ()=>{resize.disconnect();io.disconnect()};
 },[]);
 return <section><div className="rg-product-row"><h3 role="button" tabIndex={0} aria-expanded={!collapsed} onClick={toggle} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle()}}}>{collapsed?"▸":"▾"}<img alt="" src={getLocalProductImage(set.product)} loading="lazy" onError={e=>e.currentTarget.style.visibility='hidden'}/>{set.product.set_name}
 <small>{t('Qualsiasi carta di questa rarità')} {pct(set.rate,set.kind)}<br/>{t('Singola stampa')} {pct(set.single)}</small></h3>
 <button type="button" className="pack-info-btn rg-product-info" aria-label={'Info '+set.product.set_name} onClick={e=>productInfo(e,set.product)}>i</button></div>
 <div ref={ref} hidden={collapsed} className="rg-prints" title={set.source||(set.product.catalogOnly?"YGOJSON":"YGOPRODeck")}>{!collapsed&&visible&&set.cards.map((card,i)=><button key={i} onClick={()=>open(card)}><Face card={card}/></button>)}</div></section>
}
function Catalog({row,close,open,view,productInfo,nested}){
 const [query,search]=useState(''),[asc,order]=useState(false),[folded,fold]=useState(new Set());
 const toggle=name=>fold(old=>{const next=new Set(old);if(!next.delete(name))next.add(name);return next});
 useEscape(()=>{if(!view){if(nested)nested();else close();}});
 const sets=useMemo(()=>row.sets.map(set=>({...set,cards:set.cards.filter(c=>[c.name,cardText(c),c.pulledSetCode,set.product.set_name].join(' ').toLowerCase().includes(query.trim().toLowerCase()))})).filter(s=>s.cards.length),[row,query]);
 const expanded=sets.some(s=>!folded.has(s.product.set_name));
 return createPortal(<div className="rg-overlay" inert={nested||view?true:undefined} onPointerDown={e=>{if(e.target===e.currentTarget)close()}}>
 <div className="rg-catalog" role="dialog"><header><b>{row.name}</b>
 <button className="packs-expand-toggle" role="switch" aria-checked={expanded} onClick={()=>fold(expanded?new Set(row.sets.map(s=>s.product.set_name)):new Set())}><span className="packs-expand-track"><span/></span>{t(expanded?'Comprimi tutto':'Espandi tutto')}</button>
 <button className="packs-btn catalog-order" onClick={()=>order(a=>!a)}>{t(asc?'Vecchi → Recenti':'Recenti → Vecchi')}</button>
 <input value={query} onChange={e=>search(e.target.value)} placeholder={t('Cerca carte...')}/><button className="panel-close pack-pool-close" onClick={close}>×</button></header>
 <article key={query+asc}>{(asc?[...sets].reverse():sets).map(set=><SetGroup productInfo={productInfo} key={set.product.set_name} set={set} collapsed={folded.has(set.product.set_name)} toggle={()=>toggle(set.product.set_name)} open={open}/>)}{!sets.length&&t('Nessuna carta trovata per questo prodotto.')}</article></div></div>,document.body)
}
export default function Gallery({db,profiles,buildPool,query,open,view,productInfo,nested}){
 const [singles,showSingles]=useState(()=>localStorage.singleTags==='1');
 const [tags,select]=useState([]),[info,setInfo]=useState(null);
 const picks=useRef(new Map());
 const rows=useMemo(()=>indexGallery(db,profiles,buildPool).map(r=>{
  const old=picks.current.get(r.name);
  const card=(old&&r.cards.find(c=>c.id===old.id&&c.pulledSetCode===old.pulledSetCode&&c.artRef===old.artRef))||pick(r);
  picks.current.set(r.name,card);return {...r,card}
 }),[db,profiles,buildPool]);
 useEffect(()=>{select(prev=>prev.filter(tag=>rows.some(r=>r.tags.includes(tag))))},[db]);
 const available=[...new Set(rows.flatMap(r=>r.tags))];
 const filtered=rows.filter(r=>matches(r,query,tags));
 return <div className="rg-page">
 <div className="rg-tags">{available.map(tag=>{
 const i=Array.from(tag).reduce((a,c)=>(a*31+c.codePointAt(0))%997,0);
 const active=tags.includes(tag),n=filtered.filter(r=>r.tags.includes(tag)).length;
 if(!active&&!singles&&rows.filter(r=>r.tags.includes(tag)).length===1)return null;
 return <button key={tag} style={{"--angle":(31+i*47%149)+"deg","--gap":(3+i%6)+"px","--tint":({Gold:"#ffda78",Secret:"#efacff",Ghost:"#ccffff",Platinum:"#bed4e0",Millennium:"#eed780"})[tag]||"hsl("+(i*137%360)+" 78% 79%)"}} data-tag={tag} aria-pressed={active} disabled={!n&&!active} onClick={()=>select(prev=>prev.includes(tag)?prev.filter(t=>t!==tag):[...prev,tag])}>{tag} <b>{n}</b></button>
 })}<button role="switch" aria-checked={singles} className="single-tags" onClick={()=>{if(singles)select(prev=>prev.filter(tag=>rows.filter(r=>r.tags.includes(tag)).length>1));localStorage.singleTags=singles?'0':'1';showSingles(!singles)}}>{t('Filtri singoli')}</button><button disabled={!tags.length} onClick={()=>select([])}>{t('Azzera')}</button></div>
 <div className="rg-scroll">{['NEW',...Object.keys(categories),'MASTER DUEL'].map(group=>{
 const list=filtered.filter(r=>r.group===group);
 return list.length?<section key={group}><h2>{group}</h2><div className="rg-grid">{list.map(row=><div key={row.name}><strong>{row.name}</strong>
 <div className="rg-sample">{row.card?<><button className="rg-card" onClick={()=>open(row.card)}><Face card={row.card}/></button><button className="pack-info-btn" aria-label={'Info '+row.name} onClick={()=>setInfo(row.name)}>i</button></>:t('Non disponibile')}</div><output>{row.split?row.split.map(([kind,rate])=><div key={kind}>{pct(rate,kind)}</div>):pct(row.rate,row.kind)}</output></div>)}</div></section>:null
 })}{!filtered.length&&<p>{t('Non disponibile')}</p>}</div>
 {info&&rows.some(r=>r.name===info)&&<Catalog productInfo={productInfo} nested={nested} row={rows.find(r=>r.name===info)} close={()=>setInfo(null)} open={open} view={view}/>}</div>
}
