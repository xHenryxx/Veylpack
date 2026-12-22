import { t } from "./i18n";import { Icon } from './DeckUI';
import React, { useEffect, useRef, useState } from 'react';
document.documentElement.dataset.operation=window.electronAPI?.startup?.mode||'performance';
const read = (key) => Math.max(50, Math.min(150, Number(localStorage.getItem(key)) || 100));
export function graphicsLevel(){let value=localStorage.getItem('graphicsLevel');if(!['off','low','medium','high'].includes(value)){const old=localStorage.getItem('performanceMode');value=old==='light'?'low':old==='full'?'high':((navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4)?'low':'medium';localStorage.setItem('graphicsLevel',value);}return value;}
const apply=()=>{const level=graphicsLevel();document.documentElement.dataset.graphics=level;document.documentElement.dataset.performance=['off','low'].includes(level)?'light':'full';document.documentElement.style.setProperty('--ui-scale',read('uiScale')/100);document.documentElement.style.setProperty('--content-scale',read('contentScale')/100);};
export function useAppearance() {useEffect(() => {
    const select = (e) => {if (e.target.matches?.('input:not([type=range]):not([type=checkbox]):not([type=file]),textarea')) {try {e.target.select();} catch {}}};document.addEventListener('focusin',select);
    let scrollTimer;const scrolling = (e) => {if (!e.target.matches?.('.pool-scroll,.pack-simulator-page')) return;document.documentElement.classList.add('ui-scrolling');clearTimeout(scrollTimer);scrollTimer = setTimeout(() => document.documentElement.classList.remove('ui-scrolling'), 150);};document.addEventListener('scroll', scrolling, true);
    apply();window.addEventListener('appearance', apply);
    const block = (e) => {if (!e.target.closest?.('input,textarea,[contenteditable=true]')) e.preventDefault();};document.addEventListener('copy', block);document.addEventListener('contextmenu', block);
    const navbar = document.querySelector('.unified-navbar');
    const measure = () => {
      document.documentElement.style.setProperty('--nav-height', `${navbar.getBoundingClientRect().height}px`);
      const market=navbar.querySelector('.market-bar');
      delete navbar.dataset.room;
      if(market?.getAttribute('aria-hidden')==='false'){
       const left=navbar.querySelector('.app-tabs'),right=navbar.querySelector('.top-actions');
       const start=left.getBoundingClientRect().right+7;
       const available=()=>right.getBoundingClientRect().left-start-7;
       for(const variant of ['tight','small','icon']){
        if(market.offsetWidth<=available())break;
        navbar.dataset.room=variant;
       }
       const rect=navbar.getBoundingClientRect();
       const width=available();
       market.style.left=(start+width/2-rect.left)+'px';
       market.style.scale=String(Math.min(1,Math.max(.35,width/market.offsetWidth)));
      }
      const filters = navbar.querySelector('.top-filters');
      const required = [...filters.children].reduce((sum, e) => sum + Math.max(e.getBoundingClientRect().width, e.scrollWidth) + 4, 0) + navbar.querySelector('.app-tabs').getBoundingClientRect().width + navbar.querySelector('.top-actions').getBoundingClientRect().width + 40;
      navbar.dataset.wrap = 'false';const room = navbar.clientWidth - navbar.querySelector('.app-tabs').getBoundingClientRect().width - navbar.querySelector('.top-actions').getBoundingClientRect().width - 32;const natural = required - navbar.querySelector('.app-tabs').getBoundingClientRect().width - navbar.querySelector('.top-actions').getBoundingClientRect().width - 40;const scale = Math.min(1, Math.max(.7, room / Math.max(1, natural)));filters.style.zoom = scale;navbar.dataset.compact = String(natural * .7 > room);
    };
    let frame;const schedule = () => {cancelAnimationFrame(frame);frame = requestAnimationFrame(measure);};
    const observer = new ResizeObserver(schedule);
    if(navbar){
     observer.observe(navbar);
     for(const el of navbar.querySelectorAll('.app-tabs,.top-actions,.market-bar'))observer.observe(el);
     document.fonts.ready.then(schedule);
    }
    const mutation = new MutationObserver(schedule);mutation.observe(navbar, {childList:true,subtree:true,attributes:true,attributeFilter:['aria-hidden']});
    window.addEventListener('appearance', measure);window.addEventListener('filter-metrics', schedule);
    return () => {clearTimeout(scrollTimer);document.removeEventListener('scroll', scrolling, true);document.documentElement.classList.remove('ui-scrolling');document.removeEventListener('focusin', select);document.removeEventListener('copy', block);document.removeEventListener('contextmenu', block);window.removeEventListener('appearance', apply);window.removeEventListener('appearance', measure);window.removeEventListener('filter-metrics', schedule);observer.disconnect();mutation.disconnect();cancelAnimationFrame(frame);};
  }, []);}
export function AppearanceSettings({children}){
 const picker=useRef(null);useEffect(()=>{const outside=e=>{if(!picker.current?.contains(e.target))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);
 const [level,setLevel]=useState(graphicsLevel),[open,setOpen]=useState(false),[values,setValues]=useState(()=>({uiScale:read('uiScale'),contentScale:read('contentScale')}));
 const update=(key,value)=>{localStorage.setItem(key,value);setValues(v=>({...v,[key]:value}));window.dispatchEvent(new Event('appearance'));};
 return <><section className="prefs-display settings-v218"><h3><Icon kind="resize"/>{t('Visualizzazione')}</h3><div className="scaling-controls"><div>{[['uiScale','Interfaccia'],['contentScale','Contenuti']].map(([key,label])=><label key={key} className="sizing-row"><span><Icon kind={key==='uiScale'?'expand':'cards'}/>{t(label)}</span><input aria-label={t(label)} type="range" min="50" max="150" step="5" value={values[key]} style={{'--fill':`${values[key]-50}%`}} onChange={e=>update(key,Number(e.target.value))}/><output>{values[key]}%</output></label>)}</div><button className="restore-scales" title={t('Ripristina')} aria-label={t('Ripristina')} onClick={()=>{update('uiScale',100);update('contentScale',100);}}><Icon kind="refresh"/><span>{t('Ripristina')}</span></button></div></section><section className="prefs-personal"><h3><Icon kind="sparkles"/>{t("Personalizzazione")}</h3><div className="prefs-pair"><div className="effects-setting"><b><Icon kind="monitor"/>{t('Effetti grafici')}</b><div className="effects-picker" ref={picker} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);}}}><button className={`effects-choice effect-${level}`} aria-expanded={open} onClick={()=>setOpen(!open)}>{t(({off:'Off',low:'Low',medium:'Medium',high:'High'})[level])}<span className={`settings-chevron ${open?'is-open':''}`}><Icon kind="chevron"/></span></button>{open&&<div className="effects-options" role="listbox">{['off','low','medium','high'].map(value=><button key={value} role="option" aria-selected={level===value} className={`effects-choice effect-${value}`} onClick={()=>{localStorage.setItem('graphicsLevel',value);setLevel(value);setOpen(false);window.dispatchEvent(new Event('appearance'));}}>{t(({off:'Off',low:'Low',medium:'Medium',high:'High'})[value])}<span>{level===value?'✓':''}</span></button>)}</div>}</div></div>{children}</div></section></>;
}
export function NumberFilter({ name, value, step, max, onChange }) {
  return <div className={`number-filter ${value !== '' && value != null ? 'filter-active' : ''}`} data-number={name}><input aria-label={name} type="text" inputMode="numeric" placeholder={name} value={value} min="0" max={max} onChange={(e) => onChange(e.target.value === '' ? '' : Math.min(max, Math.max(0, Number(e.target.value.replace(/\D/g, '')))))} /><div><button aria-label={`Increase ${name}`} onClick={() => onChange(Math.min(max, Number(value || 0) + step))}>+</button><button aria-label={`Decrease ${name}`} onClick={() => onChange(Number(value || 0) - step < (name === 'LVL' ? 1 : 0) ? '' : Number(value || 0) - step)}>−</button></div></div>;
}
export function DownloadStatus({ status:source }) {
  const [status,setStatus]=useState(source);
  useEffect(()=>{setStatus(source)},[source]);
  useEffect(()=>window.electronAPI?.onCacheStatus?.(setStatus),[]);
  const [visible, setVisible] = useState(false);
  useEffect(() => {setVisible(Boolean(status && status.phase !== 'ready'));if (['complete', 'partial', 'offline'].includes(status?.phase)) {const timer = setTimeout(() => setVisible(false), 4500);return () => clearTimeout(timer);}}, [status?.phase]);
  if (!visible||!status) return null;
  return <div className={`download-status phase-${status.phase}`} role="status">{status.phase==='transfer'?t('Download')+' · '+status.code.toUpperCase()+' '+Math.floor(100*status.completed/status.total)+'%':status.phase==='installing'?'Packs · '+status.completed+'/'+status.total : status.phase === 'images' ? `${t('carte')} ${status.cardsCompleted || 0}/${status.cardsTotal || 0} · Packs ${status.productsCompleted || 0}/${status.productsTotal || 0}` : status.phase === 'partial' ? t('Immagini non disponibili')+' · '+status.failures : status.phase === 'complete' ? t("Completato \u2705") : status.phase === 'offline' ? t("Offline \xB7 i contenuti locali restano disponibili") : t("Controllo aggiornamenti\u2026")}</div>;
}
export function useFoilVisibility() {
  useEffect(() => {
    // React owns className: an attribute outside its props survives hover/state renders.
    const observer = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => target.dataset.foilVisible = String(isIntersecting)), { rootMargin: '80px' });
    const known = new Set();const scan = () => {document.querySelectorAll('.card-rarity-wrap').forEach((el) => {if (!known.has(el)) {known.add(el);observer.observe(el);}});for (const el of known) if (!el.isConnected) {observer.unobserve(el);known.delete(el);}};
    const mutation = new MutationObserver(scan);mutation.observe(document.getElementById('root'), { childList: true, subtree: true });scan();return () => {mutation.disconnect();observer.disconnect();};
  }, []);
}
