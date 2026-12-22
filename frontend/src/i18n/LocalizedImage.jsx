import Foil from '../foil/Foil';
import {profiles} from '../foil/materials';
import {useLanguage} from './index';

// The protocol returns an already encoded JPEG, including alternate artwork.
// A missing translation resolves to the same artwork in English in the store.
export default function LocalizedImage({card,src,foil,...props}){
 const {language}=useLanguage();
 const local=language!=='en'&&/^ygo-data:\/\/cards\/\d+\.jpg(?:\?|$)/.test(src);
 const display=local?src.split('?')[0]+'?lang='+language:src;
 if(foil&&/secret.*pharaoh/i.test(card.printFinish))foil="Secret Pharaoh’s Rare";
 return <><img {...props} decoding="async" src={display} data-localized={local?language:undefined}
   data-template={card?.type?.includes('Pendulum')?'pendulum':'standard'}/>
   {profiles[foil]&&<Foil key={display+foil} card={card} src={display} rarity={foil}/>}</>;
}
