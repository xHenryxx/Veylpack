export const normalizeMonsterType=value=>String(value||'').normalize('NFKC').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ').replace(/^winged[ -]?beast$/i,'Winged Beast').replace(/^sea[ -]?serpent$/i,'Sea Serpent');
export const cardLevel=card=>card.type?.includes('Link')?(card.linkval??card.level):card.level;
export const monsterKindMatches=(card,kind)=>{const type=card.type||'';if(!type.includes('Monster'))return false;const key=kind.replace(' Monster','').replace(' Effect','');if(key==='Normal')return type.includes('Normal');if(key==='Effect')return type.includes('Effect')||/Flip|Gemini|Toon|Spirit|Union/.test(type);return type.toLowerCase().includes(key.toLowerCase());};
const textCache=new WeakMap();
const searchable=card=>{let text=textCache.get(card);if(text===undefined){text=[card.name,card.effect,card.type,card.race,card.attribute,`ATK ${card.atk} DEF ${card.def} LVL ${cardLevel(card)} Livello ${cardLevel(card)}`,card.rarity].join(' ').toLowerCase();textCache.set(card,text);}return text;};
export function createCardFilter(filters){
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const terms=normalize(filters.name).trim().split(/\s+/).filter(Boolean),category=String(filters.category||'').toLowerCase();
 const numeric=['level','atk','def'].filter(k=>filters[k]!==''&&filters[k]!=null).map(k=>[k,Number(filters[k])]);
 return card=>{
  if(terms.length){const haystack=normalize(searchable(card)+' '+(globalThis.veylpackTranslatedSearch?.(card)||''));if(!terms.every(term=>haystack.includes(term)))return false;}
  if(filters.subcategory&&!(filters.category==='Monster'?monsterKindMatches(card,filters.subcategory):card.race===filters.subcategory))return false;
  if(filters.subtype&&!card.type?.includes(filters.subtype))return false;
  if(filters.linkMarkers?.length&&(!card.type?.includes('Link')||!filters.linkMarkers.every(m=>card.linkmarkers?.includes(m))))return false;
  if(category&&!String(card.type||'').toLowerCase().includes(category))return false;
  if(filters.attribute&&card.attribute!==filters.attribute)return false;
  if(filters.type&&normalizeMonsterType(card.race)!==normalizeMonsterType(filters.type))return false;
  return numeric.every(([k,value])=>{const stat=k==='level'?cardLevel(card):card[k];return stat!=null&&stat!==''&&Number(stat)===value;});
 };
}
const group=c=>c.type?.includes('Monster')?0:c.type?.includes('Spell')?1:2;
const spell=['Normal','Quick-Play','Continuous','Equip','Field','Ritual'],trap=['Normal','Continuous','Counter'];
export function compareStat(a,b,key){const g=group(a)-group(b);if(g)return g;if(group(a)===0){const stat=c=>Number(key==='level'?cardLevel(c):c[key])||0;return stat(b)-stat(a)||(Number(b.atk)||0)-(Number(a.atk)||0)||(Number(b.def)||0)-(Number(a.def)||0)||a.name.localeCompare(b.name);}const order=group(a)===1?spell:trap;return order.indexOf(a.race)-order.indexOf(b.race)||a.name.localeCompare(b.name);}
export function quantityMap(cards){const counts=new Map();for(const c of cards)counts.set(c.name,(counts.get(c.name)||0)+1);return counts;}
