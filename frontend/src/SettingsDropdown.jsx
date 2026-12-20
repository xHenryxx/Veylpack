
import LanguagePicker,{Flag} from './i18n/LanguagePicker';
import {t,locale,formatBytes,useLanguage} from './i18n';
import './SettingsV218.css';
import './Settings220.css';
import useAnchoredPanel from './AnchoredPanel';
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
   await window.electronAPI.operationMode(value);
   select(value);document.documentElement.dataset.operation=value;
   window.dispatchEvent(new Event('appearance'));
  }catch{fail(true)}finally{busy(false)}
 }
 return <div className="operation-row">
  <div role="group" aria-label={t('Profilo operativo')}>
   {['speed','performance'].map(value=><button key={value} disabled={pending} aria-pressed={mode===value} onClick={()=>change(value)}>{t(value==='speed'?'Velocità':'Prestazioni')}</button>)}
  </div>
  {failed&&<span role="alert">{t('Errore')}</span>}
  <button className="coffee" onClick={()=>window.electronAPI.support()} title="Ko-fi · xhenryx">☕ Buy me a coffee <span>♥</span></button>
 </div>;
}
function DiskUsage({storage:s}){
 if(!s)return null;
 const fields=[['Applicazione',s.runtime],['EXE portatile',s.portable],['Database',s.english],['Immagini',s.cards+s.products],['Cache',s.cache],['Altri dati',s.other]];
 return <details className="disk-details">
  <summary>{s.missed?t('Misura parziale'):s.allocated==null?t('Dimensione logica'):t('Spazio su disco')+' · '+formatBytes(s.allocated)}</summary>
  <div>{fields.filter(([,size])=>size>0).map(([label,size])=><span key={label}>{t(label)} <b>{formatBytes(size)}</b></span>)}
   {Object.entries(s.languages).map(([code,size])=><span key={code}><Flag code={code}/> {code.toUpperCase()} <b>{formatBytes(size)}</b></span>)}
   <span>{t('Dimensione logica')} <b>{formatBytes(s.bytes)}</b></span>
  </div>
 </details>;
}
function Tile({kind,icon,label,value,storage}){
 const rows=!storage?[]:kind==='cards'?[['en',storage.cards+storage.english],...Object.entries(storage.languages)]:[['',kind==='other'?storage.cache+storage.other:kind==='runtime'?storage.runtime+storage.portable:storage[kind]]];
 return <div tabIndex={0} className={'metric '+kind}><div><Icon kind={icon}/><b>{value}</b>{t(label)}</div><div className="weights">{rows.map(([code,n])=><span key={code}>{code&&<Flag code={code}/>}{n>=1e9?formatBytes(n):(n/1e6).toLocaleString(locale(),{maximumFractionDigits:2})+' MB'}</span>)}</div></div>
}
export default function SettingsDropdown({anchor,onUpdateOfflineData,offlineUpdateStatus='',isUpdatingOffline=false,close}){
 useLanguage();const position=useAnchoredPanel(anchor,{wide:true}),[stats,setStats]=useState(cachedStats),dialog=useRef(null);
 useEffect(()=>{
  let live=true,timer;
  const update=()=>readStorage()?.then(v=>{if(live)setStats(v)}).catch(()=>{});
  const refresh=()=>{clearTimeout(timer);timer=setTimeout(update,800)};
  const stop=window.electronAPI?.onCacheStatus?.(s=>{if(s.phase==='complete'||s.phase==='partial')refresh()});
  const stopLanguage=window.electronAPI?.onLanguageStatus?.(refresh);
  const stopImages=window.electronAPI?.onLocalizedImage?.(e=>{if(e.phase==='images'&&e.completed===e.total)refresh()});
  update();
  const previous=document.activeElement;
  dialog.current?.focus({preventScroll:true});
  return()=>{live=false;clearTimeout(timer);stop?.();stopImages?.();stopLanguage?.();if(previous?.isConnected)previous.focus({preventScroll:true})};
 },[]);
 const count=n=>Number(n||0).toLocaleString(locale());
 return createPortal(<div className="settings-anchor-layer" onKeyDown={e=>{if(e.key==='Escape')close();}}><div style={position} ref={dialog} tabIndex={-1} className="settings-panel settings-redesign prefs220" role="dialog" aria-modal="false" aria-label={t('Impostazioni')}>
 <button className="settings-panel__close" onClick={close} aria-label={t('Chiudi impostazioni')}><Icon kind="close"/></button>
 <AppearanceSettings><LanguagePicker/></AppearanceSettings>
 <section className="prefs-management"><h3><Icon kind="file"/>{t('Gestione')}</h3>
 <OperatingProfile/>
 <div className="management-row"><div className="total-data"><Icon kind="database"/><span><b>{stats?formatBytes(stats.bytes):'…'}</b>{t('Dati totali Veylpack')}</span></div>
 <div><button className="settings-update-btn" onClick={onUpdateOfflineData} disabled={isUpdatingOffline}><Icon kind="refresh"/>{isUpdatingOffline?t('Aggiornamento…'):t('Controlla aggiornamenti')}</button><small>{t('Ultimo check:')} {stats?.checkedAt?new Date(stats.checkedAt).toLocaleDateString(locale()):'—'}</small></div></div>
 <div className="prefs-tiles">{[['cards','cards','carte',stats?.cards],['products','cube','prodotti',stats?.products],['runtime','code','file runtime',stats?.storage?.runtimeFiles],['other','more','altri file',stats?.storage?.otherFiles]].map(([kind,icon,label,n])=><Tile key={kind} {...{kind,icon,label}} value={stats?count(n):'…'} storage={stats?.storage}/>)}<button className="metric folder" onClick={()=>window.electronAPI?.openYgoDataFolder()}><Icon kind="external"/>{t('Apri cartella')}</button></div><DiskUsage storage={stats?.storage}/></section>
 </div></div>,document.body);
}
