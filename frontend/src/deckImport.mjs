// Explicit IDs remain part of the editable representation, never name aliases.
export const normalizeName = value => String(value).normalize('NFKC').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim().toLowerCase();
export function parseDeck(text) {
 const entries=[]; let section='main';
 const ydke=String(text).match(/ydke:\/\/([^!\s]*)!([^!\s]*)!([^!\s]*)!/i);
 if(ydke){ydke.slice(1).forEach((part,index)=>{const bytes=Uint8Array.from(atob(part),c=>c.charCodeAt(0));if(bytes.length%4)throw Error('Invalid YDKE: incomplete identifiers');const view=new DataView(bytes.buffer);for(let n=0;n<bytes.length;n+=4)entries.push({section:['main','extra','side'][index],id:String(view.getUint32(n,true)),quantity:1});});return entries;}
 for(const raw of String(text).replace(/\r/g,'').split('\n')){
  const line=raw.trim().replace(/\\$/,'').trim();if(!line)continue;
  const heading=line.match(/^(?:[#！!]?)(main|extra|side)(?:\s+deck)?\s*:?(?:\s*)$/i);if(heading){section=heading[1].toLowerCase();continue;}if(line.startsWith('#'))continue;
  const annotated=line.match(/^(?:(\d+)\s*[x×]?\s+)?(.+?)\s*\[ID:\s*(\d+)\]$/i);
  if(annotated){entries.push({section,quantity:Number(annotated[1]||1),name:annotated[2],id:annotated[3]});continue;}
  if(/^\d+$/.test(line)){entries.push({section,quantity:1,id:line});continue;}
  const suffix=line.match(/^(.+?)\s+[x×](\d+)$/i);
  const amount=line.match(/^(\d+)\s*[x×]?\s+(.+)$/i)||(suffix?[suffix[0],suffix[2],suffix[1]]:null);
  if(amount)entries.push({section,quantity:Number(amount[1]),name:amount[2]});else entries.push({section,quantity:1,name:line});
 }
 return entries.map((entry,index)=>({...entry,key:`${entry.section}:${index}`}));
}
export function catalogIndex(cards=[],localizedName=card=>card.name){
 const ids=new Map(),names=new Map();
 for(const card of cards){
  const variants=[card,...(card.card_images||[]).filter(image=>String(image.id)!==String(card.id)).map((image,i)=>({...card,id:image.id,catalogId:card.id,artwork:i+2,local_image:image.local_image||`ygo-data://cards/${image.id}.jpg`,card_images:[image]}))];
  const aliases=[...new Set([card.name,localizedName(card)].map(normalizeName))];for(const name of aliases)if(!names.has(name))names.set(name,[]);
  for(const candidate of variants){if(!ids.has(String(candidate.id)))ids.set(String(candidate.id),candidate);for(const name of aliases)if(!names.get(name).some(c=>String(c.id)===String(candidate.id)))names.get(name).push(candidate);}
 }return {ids,names};
}
export function normalizeDeck(entries,index){
 return ['main','extra','side'].map(section=>{const group=entries.filter(e=>e.section===section);if(!group.length)return '';return `${section[0].toUpperCase()+section.slice(1)} Deck:\n`+group.map(e=>`${e.quantity} ${e.id?(index.ids.get(e.id)?.name||e.name||'ID not found')+' [ID: '+e.id+']':e.name}`).join('\n');}).filter(Boolean).join('\n\n');
}
export const FORMAT_DATES={GOAT:'2005-04-01',EDISON:'2010-04-24',TENGU:'2011-09-01',HAT:'2014-05-01'};
function legality(card,format,banlist){
 const issues=[];const date=banlist.formatEndDate||FORMAT_DATES[format];const released=card.misc_info?.[0]?.tcg_date;
 if(!banlist.whitelist&&date&&released&&released>date)issues.push(`TCG release ${released}, after format ${format}`);
 if(banlist.whitelist&&!banlist.allowedIds?.[card.id]&&!banlist.allowedIds?.[card.catalogId])issues.push('This ID/version is not included in the format list');
 if(card.historicalAlias&&['MODERN','MASTER_DUEL','GENESYS'].includes(format))issues.push('Pre-errata version: historical text is not valid in this format');
 const limit=banlist?.byId?.[card.id]??banlist?.byName?.[normalizeName(card.name)];
 if(format&&format!=='GENESYS'&&limit===0)issues.push('Card forbidden by the selected banlist');
 return {issues,limit};
}
export function resolveDeck(entries,index,{format='',banlist={},choices={}}={}){
 const resolved=entries.map((entry,i)=>{
  const key=entry.key||`${entry.section}:${i}`;let candidates=(entry.correctionId||entry.id)?[index.ids.get(entry.correctionId||entry.id)].filter(Boolean):(index.names.get(normalizeName(entry.name))||[]);
  if(!entry.id&&!entry.correctionId&&candidates.length>1&&candidates.every(c=>(c.catalogId||c.id)===(candidates[0].catalogId||candidates[0].id)&&c.desc===candidates[0].desc&&c.type===candidates[0].type))candidates=[candidates[0]];
  if(!entry.id&&!choices[key]&&candidates.length>1&&format){const compatible=candidates.filter(c=>!legality(c,format,banlist).issues.length);if(compatible.length===1)candidates=compatible;}
  const chosen=choices[key];const card=chosen?candidates.find(c=>String(c.id)===String(chosen)):candidates.length===1?candidates[0]:null;
  const status=!Number.isSafeInteger(entry.quantity)||entry.quantity<1||entry.quantity>10000?'invalid':!candidates.length?'missing':!card?'ambiguous':'resolved';
  return {...entry,key,candidates,card,status,issues:card?legality(card,format,banlist).issues:[]};
 });
 const totals=new Map();for(const row of resolved)if(row.card&&!row.ignored)totals.set(row.card.catalogId||row.card.id,(totals.get(row.card.catalogId||row.card.id)||0)+row.quantity);
 for(const row of resolved)if(row.card&&!row.ignored&&format&&format!=='GENESYS'){const {limit}=legality(row.card,format,banlist);if(limit>0&&totals.get(row.card.catalogId||row.card.id)>limit)row.issues.push(`Copies exceed the limit of ${limit}`);}
 return resolved;
}

export function groupEntries(entries){const groups=new Map();for(const e of entries){const key=`${e.section}:${e.id?'id:'+e.id:'name:'+normalizeName(e.name)}`;if(groups.has(key))groups.get(key).quantity+=e.quantity;else groups.set(key,{...e,key,originalId:e.originalId||e.id||null});}return [...groups.values()];}
export function displayDeck(entries,index){return ['main','extra','side'].map(section=>{const group=entries.filter(e=>e.section===section);return group.length?`${section[0].toUpperCase()+section.slice(1)} Deck:\n`+group.map(e=>`${e.quantity} ${index.ids.get(e.correctionId||e.id)?.name||e.name||'ID '+e.id}`).join('\n'):'';}).filter(Boolean).join('\n\n');}
export function reconcileEntries(text,previous,index,localizedName=card=>card.name){const used=new Set();return groupEntries(parseDeck(text)).map(e=>{const old=previous.find(p=>!used.has(p.key)&&p.section===e.section&&normalizeName((index.ids.get(p.correctionId||p.id)&&localizedName(index.ids.get(p.correctionId||p.id)))||p.name||'ID '+p.id)===normalizeName(e.name||''));if(!old)return e;used.add(old.key);return {...old,quantity:e.quantity};});}
