// Slot-based collation. Sources and assumptions: docs/PULL_RATES.md.
const COMMONS=new Set(['Common','Short Print','Super Short Print','N Rarity']);
const weights={Common:1,Rare:.65,'Super Rare':.2,'Ultra Rare':1/12,'Ultimate Rare':1/24,'Secret Rare':1/24,'Ghost Rare':1/288,'Starlight Rare':1/576,'Quarter Century Secret Rare':1/96,'Collector’s Rare':1/24,'Pharaoh’s Rare':1/144,'10000 Secret Rare':1/10000};
export const estimatedWeight=r=>weights[r]??(/Secret/.test(r)?1/24:/Ultimate|Collector/.test(r)?1/24:/Gold|Parallel|foil|Mosaic/i.test(r)?.15:.1);
export function resolvePackModel(groups,profile={},setName=''){
 const counts=Object.fromEntries(groups.filter(([,a])=>a.length).map(([r,a])=>[r,a.length])),names=Object.keys(counts),slots=[];let source=profile.source||'estimated',family='existing',repaired=[];
 const distribution=values=>{const entries=Object.entries(values).filter(([r,w])=>counts[r]&&Number.isFinite(w)&&w>0),sum=entries.reduce((s,[,w])=>s+w,0);return Object.fromEntries(entries.map(([r,w])=>[r,w/sum]));};
 const add=(count,values)=>{const probabilities=distribution(values);if(count>0&&Object.keys(probabilities).length)slots.push({count:Math.ceil(count),probabilities});};
 const commons=Object.fromEntries(names.filter(r=>COMMONS.has(r)).map(r=>[r,counts[r]]));
 const common=n=>add(n,commons),rare=n=>add(n,{'Rare':1,'Black Rare':1});
 const foil=(n,values,remainder)=>{const v={...values},sum=Object.entries(v).reduce((s,[r,w])=>s+(counts[r]?w:0),0);if(remainder&&counts[remainder])v[remainder]=(v[remainder]||0)+Math.max(0,1-sum);add(n,v);};
 const name=setName.toLowerCase();
 const upgrades=names.filter(r=>/Ultimate|Collector/.test(r)),upgradeWeights=Object.fromEntries(upgrades.map(r=>[r,(1/6)/upgrades.length]));
 const market=profile.market;
 if(market==='MD'){
  const selection=profile.mdType==='Selection',secret=profile.mdType==='Secret';
  const base={'MD N':.55,'MD R':.35,'MD SR':.075,'MD UR':.025};
  const documented=(selection||secret)&&names.length===4&&names.every(r=>base[r])&&!profile.incomplete;
  family=secret?'featured':'digital';
  source=documented?'documented_md':'simulated_digital';
  const any=Object.fromEntries(names.map(r=>[r,base[r]||estimatedWeight(r)]));
  // A Secret Pack's other four draws are from an unrelated pool. Offer only
  // its four featured draws. No guaranteed bundle or pity counter is implied.
  if(secret||selection||/master pack/.test(name)){
   add(secret?3:7,any);
   add(1,counts['MD R']?{'MD R':.90,'MD SR':.075,'MD UR':.025}:any);
  }else add(/reward|result/.test(name)?1:Math.min(8,Object.values(counts).reduce((a,b)=>a+b,0)),any);
 }else if(/\b(promo(?:tional)?s?|prize|giveaway|attendance|bonus card|magazine)\b/i.test(name)&&String(profile.source).startsWith('fallback')){
  family='promo';source='estimated_single';
  add(1,Object.fromEntries(names.map(r=>[r,counts[r]])));
 }else if(market==='OCG'||profile.catalogOnly){
  family=market==='OCG'?'ocg':'supplement';
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const any=Object.fromEntries(names.map(r=>[r,estimatedWeight(r)]));
  const size=/promo|prize|giveaway|preview|magazine|duel terminal|jump|attendance|bonus card/.test(name)?1:Math.min(total,market==='OCG'?5:9);
  source='simulated_slots';
  if(market==='OCG'&&size===5&&counts.Common&&counts.Rare&&counts['Super Rare']&&counts['Ultra Rare']){
   common(3);
   add(1,{Common:.8,'Super Rare':.2});
   foil(1,{'Ultra Rare':3/30,'Ultimate Rare':1/30,'Secret Rare':1/30},'Rare');
  }else if(size>1&&Object.keys(commons).length&&names.some(r=>!COMMONS.has(r))){
   common(size-1);
   add(1,Object.fromEntries(Object.entries(any).filter(([r])=>!COMMONS.has(r))));
  }else add(size,any);
 }else if(/^(ots tournament|astral|ultimate tournament) pack/.test(name)){family='tournament-foil';source='community_estimate_ygoprog';common(2);foil(1,{'Ultimate Rare':name.startsWith('ultimate')?.1:.05},'Super Rare');}
 else if(/^tournament pack/.test(name)){family='tournament';source='community_estimate_ygoprog';common(2);foil(1,{'Rare':1/3,'Super Rare':1/18,'Ultra Rare':1/108},'Common');}
 else if(/^(champion|turbo) pack/.test(name)){family='tournament';source='community_estimate_ygoprog';common(2);foil(1,{'Super Rare':1/12,'Ultra Rare':name.startsWith('turbo')?1/32:1/48,...(name.startsWith('turbo')?{'Ultimate Rare':1/32}:{})},'Rare');}
 else if(/^battle pack(?::| [23]:)/.test(name)){family='battle';source='official_slots';common(3);rare(1);add(1,{'Starfoil Rare':1,'Mosaic Rare':1,'Shatterfoil Rare':1});}
 else if(/^25th anniversary rarity collection(?: ii)?$/.test(name)){family='rarity-collection';source='official_upgrade_rates_equal_split_estimate';const two=name.endsWith(' ii');add(two?3:2,{'Super Rare':1});add(two?4:2,{'Ultra Rare':5/6,...upgradeWeights});add(two?2:1,{'Secret Rare':.75,'Platinum Secret Rare':.125,'Quarter Century Secret Rare':.125});}
 else if(/^premium gold/.test(name)){family='gold';source='official_slots';add(3,{'Gold Rare':1});add(2,{'Gold Secret Rare':1});}
 else if(/^maximum gold/.test(name)){family='gold';source='official_slots';add(5,{'Rare':1});add(2,{'Premium Gold Rare':1});}
 else if(/^gold series/.test(name)){family='gold';source='family_slot_estimate';common(22);add(3,{'Gold Rare':1,'Ghost Rare':.05});}
 else if(/legendary collection kaiba.*mega pack/.test(name)){family='mega';source='official_slots';add(6,{'Ultra Rare':1});add(4,{'Secret Rare':1});}
 else if(/mega.pack/i.test(name)&&names.some(r=>/Secret/.test(r))){family='mega';source='family_slot_estimate';common(/201[4-8]/.test(name)?12:9);rare(1);add(2,{'Super Rare':1});add(2,{'Ultra Rare':1});add(1,Object.fromEntries(names.filter(r=>/Secret/.test(r)).map(r=>[r,1])));}
 else if(/^duel terminal/.test(name)){family='terminal';source='catalog_weight_estimate';add(1,Object.fromEntries(names.map(r=>[r,counts[r]*(/Ultra/.test(r)?.25:/Super/.test(r)?.5:1)])));}
 else if(!Object.keys(commons).length&&counts.Rare&&names.some(r=>/Collector/.test(r))){family='deck-build';source='family_slot_estimate';rare(6);foil(1,{'Ultra Rare':1/8,'Collector’s Rare':1/24},'Super Rare');}
 else if(/^speed duel tournament pack/.test(name)){family='speed-tournament';source='family_slot_estimate';common(2);foil(1,{'Ultra Rare':1/20},'Super Rare');}
 else if(/^duelist pack/.test(name)){family='duelist';source='community_estimate_ygoprog';common(3);rare(1);foil(1,{'Super Rare':.2,'Ultra Rare':1/15,...(/kaiba/.test(name)?{'Ultimate Rare':1/24}:{})},'Common');}
 else {
  common(Math.max(0,profile.commonsPerPack??8));
  if(profile.rareGuaranteed&&profile.foilExtra)rare(1);
  const pulls=Object.fromEntries(Object.entries(profile.pulls||{}).filter(([r,w])=>counts[r]&&w>0&&Number.isFinite(w)));
  const fallback=profile.foilExtra&&counts['Super Rare']?'Super Rare':counts.Rare?'Rare':counts.Common?'Common':names.find(r=>!COMMONS.has(r));
  foil(1,pulls,fallback);
  // All-foil products need a full pack rather than just the single generic foil.
  if(!Object.keys(commons).length&&slots.length===1&&String(profile.source).startsWith('fallback'))slots[0].count=5;
 }
 // Reachability safety net: add only missing rarities to a suitable existing slot,
 // then normalize all probabilities together (never truncate a cumulative tail).
 if(!slots.length&&names.length)add(1,Object.fromEntries(names.map(r=>[r,estimatedWeight(r)])));
 const additions=new Map();for(const r of names){if(slots.some(s=>s.probabilities[r]>0))continue;repaired.push(r);const base=slots.find(s=>Object.keys(s.probabilities).some(k=>COMMONS.has(k))),slot=(COMMONS.has(r)||r==='Rare')&&base?base:slots.at(-1);if(!additions.has(slot))additions.set(slot,{});additions.get(slot)[r]=estimatedWeight(r);}
 for(const [slot,extra] of additions)slot.probabilities=distribution({...slot.probabilities,...extra});
 return {slots,source,family,repaired};
}
export function ratesForModel(groups,model,fixed=false){return Object.fromEntries(groups.map(([r,a])=>[r,{pull:fixed?1:1-model.slots.reduce((p,s)=>p*Math.pow(1-(s.probabilities[r]||0),s.count),1),pool:a.length/groups.reduce((n,[,v])=>n+v.length,0),estimated:!model.source.startsWith('official')||model.source.includes('estimate')||model.repaired.includes(r)}]));}
export function samplePack(groups,model,rng=Math.random){const pools=new Map(groups),result=[];for(const slot of model.slots)for(let i=0;i<slot.count;i++){const entries=Object.entries(slot.probabilities);let roll=rng(),rarity=entries.at(-1)?.[0];for(const [r,p] of entries){roll-=p;if(roll<0){rarity=r;break;}}const pool=pools.get(rarity);if(pool?.length){const card=pool[Math.min(pool.length-1,Math.floor(rng()*pool.length))];result.push({...card,pulledRarity:rarity});}}return result;}
