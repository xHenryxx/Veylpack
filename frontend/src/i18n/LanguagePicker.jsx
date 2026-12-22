import {useEffect,useRef,useState} from 'react';
import {Icon} from '../DeckUI';
import {t,useLanguage,formatBytes,locale} from './index';
export function Flag({code}){return <span aria-hidden="true" className={`language-flag flag-${code||'en'}`}>{code==='pt'&&<i/>}</span>;}
export default function LanguagePicker(){
 const {language}=useLanguage();const [status,setStatus]=useState(null),[open,setOpen]=useState(false),[pending,setPending]=useState(null);const root=useRef();
 useEffect(()=>{window.electronAPI?.languageStatus?.().then(s=>{setStatus(s);});const stop=window.electronAPI?.onLanguageStatus?.(setStatus);return stop;},[]);
 useEffect(()=>{if(!open)return;const close=e=>{if(!root.current?.contains(e.target)){setOpen(false);setPending(null);}};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
 const job=status?.languages.find(l=>['downloading','verifying'].includes(l.job?.phase));const selected=status?.languages.find(l=>l.code===language);const percent=job?.job.phase==='downloading'&&job?.job.total?Math.min(100,Math.floor(job.job.received/job.job.total*100)):null;
 return <div className="language-settings-group"><div className="language-setting"><div><b className="language-heading"><Icon kind="globe"/>{t('Language')}</b></div><div className="language-picker" ref={root} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);setPending(null);}}}>
 <button className={`language-trigger ${job?'is-downloading':''} ${job&&percent==null?'is-indeterminate':''}`} aria-expanded={open} onClick={()=>{delete root.current.dataset.hover;setOpen(!open)}} style={{'--progress':`${percent||0}%`}}><Flag code={selected?.code}/><b>{selected?.name||'English'}</b><span className={`settings-chevron ${open&&!job?'is-open':''}`}>{job?(percent==null?'…':percent+'%'):<Icon kind="chevron"/>}</span></button>
 {job&&<small role="status">{t(job.job.phase==='verifying'?'Verifying':'Download')} {job.code.toUpperCase()} · {formatBytes(job.job.received||0)} / {formatBytes(job.job.total||0)} {!job.bundled&&<button onClick={()=>window.electronAPI.languageCancel(job.code)}>{t('Cancel')}</button>}</small>}
 {open&&<div className={`language-options ${pending?'confirming':''}`} onMouseLeave={e=>{if(root.current)delete root.current.dataset.hover}} style={{'--language-count':status?.languages.length||5}}>
 <div className="language-option-list" role="listbox">{status?.languages.map((l,i)=><button role="option" aria-selected={l.code===language} key={l.code} onMouseEnter={e=>root.current.dataset.hover=i} className={pending?.code===l.code?'pending-language':''} style={{'--option-index':i}} disabled={!!pending||!!job} onClick={()=>{if(l.installed){window.electronAPI.languageActivate(l.code);setOpen(false);}else setPending(l);}}><span>{l===job?'↻':l.installed?'✓':<Icon kind="import"/>}</span><Flag code={l.code}/><b>{l.name}</b><small>{l===job?(percent??0)+'%':['error','cancelled'].includes(l.job?.phase)?t('Resume'):''}</small></button>)}</div>
 {!pending&&status?.languages.map((l,i)=>l.installed&&!l.bundled&&<button key={l.code} className="remove-lang" data-index={i} style={{top:9+i*36}} disabled={!!job} aria-label={t('Elimina lingua')+' '+l.name} onClick={()=>setPending({...l,remove:true})}><Icon kind="trash"/></button>)}
 {pending&&<div className="language-confirm" role="group" aria-label={t('Confirm')}><strong>{t(pending.remove?'Elimina lingua':'Download')} {pending.name}?</strong>{!pending.remove&&<small>≈ {formatBytes(pending.bytes)}</small>}<div><button aria-label={t('Cancel')} onClick={()=>setPending(null)}>×</button><button aria-label={t('Confirm')} onClick={()=>{if(pending.remove)window.electronAPI.languageRemove(pending.code).then(()=>window.dispatchEvent(new Event('stats-refresh'))).catch(e=>alert(e.message));else window.electronAPI.languageInstall(pending.code);setPending(null);setOpen(false);}}>✓</button></div></div>}
 </div>}

 </div></div></div>;
}
