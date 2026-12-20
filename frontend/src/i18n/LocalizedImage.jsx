import Foil from '../foil/Foil';
import {profiles} from '../foil/materials';
import {useEffect,useRef,useState} from 'react';
import {useLanguage,localizedRecord} from './index';
const cache=new Map(),pending=new Map();
window.electronAPI?.onLanguageStatus?.(status=>{
 for(const l of status.languages)if(!l.installed)for(const key of cache.keys())if(key.startsWith(l.code+':'))cache.delete(key);
});
function getImage(code,id,artId,revision,repair){const key=`${code}:${id}:${artId}:${revision}`;if(cache.has(key))return Promise.resolve(cache.get(key));if(!pending.has(key))pending.set(key,window.electronAPI.localizedImage({code,id:Number(id),artId:Number(artId),repair}).then(url=>{return url;}).catch(()=>null).finally(()=>pending.delete(key)));return pending.get(key);}
export default function LocalizedImage({card,src,foil,...props}){const {language,revision}=useLanguage();const [image,setImage]=useState(null),ref=useRef();const id=card?.id,sourceId=Number(String(src||'').match(/(?:\/|%2F)(\d+)\.(?:jpg|png|webp)/i)?.[1]),artId=card?.card_images?.some(i=>i.id===sourceId)?sourceId:card?.card_images?.[0]?.id||id;
 const record=localizedRecord(card),fingerprint=record?revision:'';const key=language+':'+id+':'+artId+':'+fingerprint;
 const ready=language==='en'?null:cache.get(key);
 useEffect(()=>{
  if(ready||language==='en'||!id||!window.electronAPI?.localizedImage)return;
  let live=true,timer,attempt=0;
  const retry=()=>{if(live&&attempt<2)timer=setTimeout(load,700*++attempt);};
  const load=()=>{
  getImage(language,id,artId,fingerprint,attempt>0).then(async url=>{
   if(!live)return;if(!url)return retry();
   const probe=new Image();probe.src=url;
   try{await probe.decode();if(live){if(cache.size>=512)cache.delete(cache.keys().next().value);cache.set(key,url);setImage({key,url});}}catch{cache.delete(key);retry();}
  });
  };
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)){observer.disconnect();load();}
  },{rootMargin:'250px'});
  if(ref.current)observer.observe(ref.current);
  return()=>{live=false;observer.disconnect();clearTimeout(timer)};
 },[key,ready]);
 if(foil&&/secret.*pharaoh/i.test(card.printFinish))foil="Secret Pharaoh’s Rare";
 const display=ready||(image?.key===key?image.url:null);
 return <><img {...props} ref={ref} src={display||src} data-localized={display?language:undefined} data-template={card?.type?.includes('Pendulum')?'pendulum':'standard'} onError={e=>{if(display&&e.currentTarget.getAttribute('src')===display){cache.delete(key);e.currentTarget.src=src;}else props.onError?.(e)}}/>{profiles[foil]&&<Foil key={(display||src)+foil} card={card} src={display||src} rarity={foil}/>}</>;
}
