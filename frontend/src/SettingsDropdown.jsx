
import LanguagePicker,{Flag} from './i18n/LanguagePicker';
import {t,locale,formatBytes,useLanguage} from './i18n';
import './SettingsV218.css';
import './Settings220.css';
import useAnchoredPanel from './AnchoredPanel';
import {MeterSwitch} from './FrameMeter';
import {AppearanceSettings} from './Appearance';
import {Icon} from './DeckUI';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './release.css';
let cachedStats,reading;
function readStorage(){
 if(!reading)reading=window.electronAPI?.getLibraryStats?.().then(stats=>cachedStats=stats).finally(()=>reading=null);
 return reading;
}
function OperatingProfile(){
 const [mode,select]=useState(document.documentElement.dataset.operation);
 const [pending,busy]=useState(false);
 const [failed,fail]=useState(false);
 async function change(value){
  busy(true);fail(false);
  try{
   value=await window.electronAPI.operationMode(value);
   select(value);document.documentElement.dataset.operation=value;
   window.dispatchEvent(new Event('appearance'));
  }catch{fail(true)}finally{busy(false)}
 }
 return <div className="operation-row">
  <div role="group" aria-label={t('Profilo operativo')}>
   {['speed','performance'].map(value=><button key={value} disabled={pending} aria-pressed={mode===value} onClick={()=>change(value)}>{t(value==='speed'?'Velocità':'Prestazioni')}</button>)}
  </div>
  {failed&&<span role="alert">{t('Errore')}</span>}
  <MeterSwitch/>
 </div>;
}
function Tile({kind,icon,label,value,storage}){
 const rows=!storage?[]:kind==='cards'?[['en',storage.cards+storage.english],...Object.entries(storage.languages)]:[['',kind==='other'?storage.cache+storage.other:kind==='runtime'?storage.runtime+storage.portable:storage[kind]]];
 return <div tabIndex={0} className={'metric '+kind}><div><Icon kind={icon}/><b>{value}</b>{t(label)}</div><div className="weights">{rows.map(([code,n])=><span key={code}>{code&&<Flag code={code}/>}{n>=1e9?formatBytes(n):(n/1e6).toLocaleString(locale(),{maximumFractionDigits:0})+' MB'}</span>)}</div></div>
}
export default function SettingsDropdown({anchor,close}){
 useLanguage();const position=useAnchoredPanel(anchor,{wide:true}),[stats,setStats]=useState(cachedStats),dialog=useRef(null);
 useEffect(()=>{
  let live=true,timer;
  const update=()=>readStorage()?.then(v=>{if(live)setStats(v)}).catch(()=>{});
  const refresh=()=>{clearTimeout(timer);timer=setTimeout(update,800)};
  const stop=window.electronAPI?.onCacheStatus?.(s=>{if(s.phase==='complete'||s.phase==='partial')refresh()});
  const stopLanguage=window.electronAPI?.onLanguageStatus?.(refresh);
  update();
  const previous=document.activeElement;
  dialog.current?.focus({preventScroll:true});
  return()=>{live=false;clearTimeout(timer);stop?.();stopLanguage?.();if(previous?.isConnected)previous.focus({preventScroll:true})};
 },[]);
 const count=n=>Number(n||0).toLocaleString(locale());
 return createPortal(<div className="settings-anchor-layer" onKeyDown={e=>{if(e.key==='Escape')close();}}><div style={position} ref={dialog} tabIndex={-1} className="settings-panel settings-redesign prefs220" role="dialog" aria-modal="false" aria-label={t('Impostazioni')}>
 <button className="settings-panel__close" onClick={close} aria-label={t('Chiudi impostazioni')}><Icon kind="close"/></button>
 <AppearanceSettings><LanguagePicker/></AppearanceSettings>
 <section className="prefs-management"><h3><Icon kind="file"/>{t('Gestione')}</h3>
 <div className="management-head">
  <OperatingProfile/>
  <div className="coffee-note">
   <span>{t('Ti piace Veylpack?')}</span>
   <svg viewBox="0 0 32 40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 9c16-4 30 9 18 15-8 4-9-5-3-5 8 0 10 11 4 18m-4-7 4 7 7-5"/>
    <path d="M19 1v6m-3-3h6M5 17v4m-2-2h4" stroke="#ffe0a3" strokeWidth="1.4"/>
   </svg>
  </div>
 </div>
 <div className="management-row"><div className="total-data"><Icon kind="database"/><span><b>{stats?formatBytes(stats.bytes):'…'}</b>{t('Dati totali Veylpack')}</span></div>
 <button className="coffee" onClick={()=>window.electronAPI.support()} title="Ko-fi · xHenryx">
 <svg viewBox="0 0 76 64" aria-hidden="true">
  <ellipse cx="36" cy="57" rx="27" ry="3" fill="#121538" opacity=".48"/>
  <g className="cup">
   <path className="steam" d="M25 20q4-4 0-8T26 4m9 15q5-4 1-8T38 2" stroke="#ffe0db" strokeWidth="2" fill="none" strokeLinecap="round"/>
   <path d="M51 27h6a8 8 0 0 1 0 16h-9" fill="none" stroke="#dacbfa" strokeWidth="5"/>
   <path d="M12 25h42l-2 12q-1 18-19 18T14 37Z" fill="#fff5ec"/>
   <ellipse cx="33" cy="25" rx="21" ry="5.6" fill="#ffe2c6"/>
   <ellipse cx="33" cy="26" rx="18" ry="3.6" fill="#8d4935"/>
   <path d="M24 37v2m17-2v2m-11 2q3 5 6 0" stroke="#332342" strokeWidth="2.6" strokeLinecap="round" fill="none"/>
   <path d="M20 42h3m19 0h3" stroke="#ff9d9f" strokeWidth="3" strokeLinecap="round"/>
   <path className="heart" d="M55 20 47 12C40 4 52 1 55 8 59 1 69 5 63 12Z" fill="#ff7895"/>
   <path className="spark" fill="#ffd98c" d="M10 10l2 6 5 1-5 2-2 6-2-6-5-2 5-1Z"/>
  </g>
 </svg>
 <b>Buy me a coffee</b></button></div>
 <div className="prefs-tiles">{[['cards','cards','carte',stats?.cards],['products','cube','prodotti',stats?.products],['runtime','code','file runtime',stats?.storage?.runtimeFiles],['other','more','altri file',stats?.storage?.otherFiles]].map(([kind,icon,label,n])=><Tile key={kind} {...{kind,icon,label}} value={stats?count(n):'…'} storage={stats?.storage}/>)}<button className="metric folder" onClick={()=>window.electronAPI?.openYgoDataFolder()}><Icon kind="external"/>{t('Apri cartella')}</button></div></section>
 </div></div>,document.body);
}
