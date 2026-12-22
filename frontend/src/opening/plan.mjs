// Packaging is presentation data. Never consult this file when selecting prints.
import cartons from './cartons.json' with {type:'json'};

export const models={
 booster:['foil pouch','aluminized film','tear','packs'],
 digital:['holographic sleeve','iridescent glass','split','packs'],
 deck:['tuck carton','printed board','flaps','decks'],
 display:['counter display','laminated board','display','packs'],
 tin:['pressed tin','brushed steel','hinge','tins'],
 case:['attaché case','anodized aluminium','latches','cases'],
 collection:['presentation tray','cloth and gold','drawer','collections'],
 relic:['presentation box','black lacquer','lift','collections'],
 book:['binder','embossed board','book','collections'],
 envelope:['presentation sleeve','pearl paper','peel','promos']
};
const exceptions=new Map([
 ['25th anniversary ultimate kaiba set',{kind:'case',inserts:3}],
 ['millennium box gold edition',{kind:'relic',inserts:3,face:[.045,.256,.61,.20,.946,.508,.26,.646]}],
 ['25th anniversary tin: dueling mirrors',{kind:'tin',inserts:3}],
 ['2019 gold sarcophagus tin',{kind:'tin',inserts:3,gilded:true}],
 ['legendary decks ii',{kind:'collection',inserts:3,face:[.054,.063,.982,.076,.912,.717,.109,.971]}],
 ["yugi's legendary decks",{kind:'collection',inserts:3}],
 ['legendary dragon decks',{kind:'collection',inserts:3}],
 ['structure deck: yugi muto',{kind:'deck',face:[.045,.187,.861,.16,.874,.852,.12,.968]}]
]);
export const simpleName=s=>s.toLowerCase().replace(/ · (?:ocg|md)$/,'').replaceAll('’',"'").trim();
export function packageFor(product,profile={},aspect=0){
 const market=product.format||product.set_name?.match(/ · (OCG|MD)$/)?.[1]||profile.market||'TCG',name=simpleName(product.set_name||'');
 const id=market+':'+name,table=cartons[id],manual=product.packaging||{};
 const override={...exceptions.get(name),...manual};
 const file=product.packHint||product.set_image?.split('/').pop()||'';
 const type=(profile.type||'').replace(/[_-]/g,' ');
 let kind,reason;
 if(Object.hasOwn(models,manual.kind)){kind=manual.kind;reason='override';}
 else if(market==='MD'||product.mdType){kind='digital';reason='market';}
 else if(override.kind){kind=override.kind;reason='edition';}
 else if(/booster box|display box/i.test(type+' '+name)){kind='display';reason='display';}
 else if(/mega[ -]?pack|deck (build|construction|custom|modification)|deck[ -]builder/.test(name)){kind='booster';reason='inner pack';}
 else if(/\btins?\b/i.test(type+' '+name)||/-Tin[A-Z]/.test(file)){kind='tin';reason='canister';}
 else if(/\b(?:briefcase|attache|suitcase)\b/.test(name)){kind='case';reason='case';}
 else if(/sneak peek|participation card|premiere! promo|championship|prize card|sweepstakes|collaboration card|duel terminal|vendor edition/.test(name)){kind='envelope';reason='promo';}
 else if(/special edition|chapter 1|ghosts from the past|legendary duelists: season|dragons of legend: the complete|maximum gold|magnificent mavens|master collection|advent calendar|^speed duel( gx)?: /.test(name)){kind='collection';reason='tray';}
 else if(/legendary .*decks|legendary decks|collector box|speed duel.*box|box set|legendary collection|starter set|deck set|gift set/i.test(name)){kind='collection';reason='tray';}
 else if(/\bbox\b|gold edition|anniversary set|premium collection|gold series/.test(name)&&!/\bstarter box\b/.test(name)){kind='relic';reason='box';}
 else if(/\b(starter|structure|preconstructed|deck|fixed)\b/i.test(type)||/\b(starter|structure|deck)\b/.test(name)||/[-_]Deck[A-Z]/.test(file)){kind='deck';reason='deck';}
 else if(table>0||/booster/i.test(type)||/(?:^|[-_])(?:Booster|BonusPack|Pack|Expansion)/i.test(file)||/dark revelation|battles of legend|maze of machines/.test(name)){kind='booster';reason='distribution';}
 else if(/\b(?:manga|jump|comic|book|guide|magazine|novel|volume|vol\.|dvd|blu-ray|strategy guide)\b/.test(name)||/[-_](Cover|VideoGame|Book)/i.test(file)){kind='book';reason='publication';}
 else if(table===-1&&product.packSize>=20){kind='deck';reason='preconstructed';}
 else if(/\b(pack|booster|duelist league|expansion|selection|premium pack)\b/.test(name)){kind='booster';reason='pack';}
 else if(aspect>.29&&aspect<.631){kind='booster';reason='image';}
 else {kind='envelope';reason=/promotional|promo|prize|tournament|championship|event|participation|qualifier|giveaway|distribution|limited edition/i.test(name+' '+file)?'promo':'fallback';}
 const perBox=kind==='booster'?(override.perBox||product.packsPerBox||Math.max(0,table||0)):0;
 const [model,material,sequence,category]=models[kind];
 return {...override,kind,market,model,material,sequence,category,reason,perBox,
  subtype:product.mdType||(/starter/.test(name)?'starter':/structure/.test(name)?'structure':model),
  inserts:override.inserts||(/legendary .*decks/.test(name)?3:1),
  contents:kind==='digital'||kind==='booster'?'cards':kind==='deck'?'deck':kind==='display'?'packs':'tray'};
}

// Compact prefix ranges. Even a ten thousand pack run shares one array of cards.
function upper(rows,value,key){
 let lo=0,hi=rows.length;
 while(lo<hi){
  const mid=(lo+hi)>>>1;
  if((key?rows[mid][key]:rows[mid])<=value)lo=mid+1;else hi=mid;
 }
 return lo;
}
export function drawAt(plan,index){
 const row=plan.rows[upper(plan.rows,index,'end')],i=index-row.start;
 return {index,first:i?row.ends[i-1]:row.first,last:row.ends[i],product:row.product,spec:row.spec,cover:row.cover,art:row.art};
}
export function locate(plan,cardIndex){
 const row=plan.rows[upper(plan.rows,cardIndex,'last')];
 return row.start+upper(row.ends,cardIndex);
}
export const clipWaves=8;
export function planOpening(records){
 const plan={count:0,rows:[],waves:[]};
 for(const row of records){
  if(!row.ends.length)continue;
  const start=plan.count;
  plan.count+=row.ends.length;
  plan.rows.push({...row,start,end:plan.count,last:row.ends.at(-1)});
 }
 const chunk=Math.ceil(plan.count/(clipWaves*4));
 for(let start=0;start<plan.count;){
  const lanes=[],row=plan.rows[upper(plan.rows,start,'end')];
  const box=row.spec.perBox;
  const display=box>1&&(start-row.start)%box===0&&row.end-start>=box?box:0;
  let stop=plan.count;
  if(chunk===1){
   for(const r of plan.rows){
    if(r.end<=start||!(r.spec.perBox>1))continue;
    const next=r.start+Math.max(0,Math.floor((start-r.start)/r.spec.perBox)+1)*r.spec.perBox;
    if(next+r.spec.perBox<=r.end)stop=Math.min(stop,next);
   }
  }
  for(let n=0;n<4&&start<stop;n++){
   const count=Math.min(chunk,stop-start);
   lanes.push({...drawAt(plan,start),count});
   start+=count;
  }
  plan.waves.push({lanes,display,end:start});
 }
 return plan;
}
