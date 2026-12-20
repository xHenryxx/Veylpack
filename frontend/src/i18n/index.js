import terms from '../../../desktop/localization/terms.json';
import {useEffect,useState} from 'react';
import catalog from './ui.json';
let language=window.electronAPI?.startup?.language||'en',translations={},english=new Map(),revision=0;const subscribers=new Set();let searchCache=new WeakMap();
const notify=()=>{revision++;for(const fn of subscribers)fn(revision);};
export const currentLanguage=()=>language;
export const locale=()=>({en:'en-US',it:'it-IT',fr:'fr-FR',de:'de-DE',pt:'pt-PT'})[language]||'en-US';
export const t=(key)=>{if(typeof key!=='string')return key;const entry=catalog[key];return entry?.[language]??entry?.en??key;};
export const term=(key)=>terms[key]?.[language]||key;
export const localizedRecord=card=>translations[card?.id]||translations[card?.catalogId]||null;
export const cardText=(card,key='name')=>{const c=translations[card?.id]||translations[card?.catalogId];return c?.[key==='effect'?'desc':key]||card?.[key]||(key==='effect'?card?.desc:'')||'';};
export function registerEnglish(cards){english=new Map(cards.map(c=>[c.id,c]));}
export function translatedSearch(card){if(searchCache.has(card))return searchCache.get(card);const c=translations[card.id]||translations[card.catalogId];const text=[c?.name,c?.desc,term(card.race),term(card.attribute),...String(card.type||'').split(' ').map(term)].filter(Boolean).join(' ');searchCache.set(card,text);return text;}
export function useLanguage(){const [r,set]=useState(revision);useEffect(()=>{subscribers.add(set);return()=>subscribers.delete(set);},[]);return {language,revision:r,t};}
let initialized=false,loadedVersion='',loading=0;
export function initializeLanguage(){if(initialized)return;initialized=true;const load=async()=>{const ticket=++loading;const data=await window.electronAPI?.languageData?.();if(!data||ticket!==loading)return;language=data.code;translations=data.cards;
if(data.dictionary)for(const [kind,dict] of Object.entries({terms,ui:catalog})){
 for(const [key,value] of Object.entries(data.dictionary[kind]||{}))if(Object.hasOwn(dict,key))dict[key][language]=value;
}searchCache=new WeakMap();document.documentElement.lang=language;notify();};load();window.electronAPI?.onLanguageStatus?.(status=>{const version=status.active+':'+(status.languages.find(l=>l.code===status.active)?.local?.hash||'bundled')+':'+(status.languages.find(l=>l.code===status.active)?.local?.supplementRevision||0);if(version!==loadedVersion){loadedVersion=version;load();}});}
export function formatBytes(n){const units=['B','KB','MB','GB'];let i=0;while(n>=1000&&i<3){n/=1000;i++;}return `${Number(n||0).toLocaleString(locale(),{maximumFractionDigits:i===2?0:2})} ${units[i]}`;}

globalThis.veylpackTranslatedSearch=translatedSearch;
