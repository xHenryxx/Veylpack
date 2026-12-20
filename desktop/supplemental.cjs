const fs=require('node:fs'),path=require('node:path');
function mergeCards(base,...extras){const byId=new Map(base.map(c=>[String(c.id),c]));for(const cards of extras)for(const card of cards||[])if(!byId.has(String(card.id)))byId.set(String(card.id),card);return [...byId.values()];}
function readSupplement(dir){try{return JSON.parse(fs.readFileSync(path.join(dir,'supplemental-cards.json'),'utf8')).data||[];}catch{return [];}}
function findRoot(value){if(typeof value!=='string'||!value.trim())return null;let current=path.resolve(value);for(let n=0;n<3;n++){if(fs.existsSync(path.join(current,'EDOPro.exe'))&&fs.existsSync(path.join(current,'expansions')))return current;const parent=path.dirname(current);if(parent===current)break;current=parent;}return null;}
function readHistorical(root,base,requests=[]){
 const {DatabaseSync}=require('node:sqlite');const byId=new Map(base.map(c=>[Number(c.id),c]));const wanted=new Set(requests.map(String));const found=[];
 for(const name of ['cards-unofficial.cdb','goat-entries.cdb','cards.cdb']){const file=path.join(root,'expansions',name);if(!fs.existsSync(file))continue;const db=new DatabaseSync(file,{readOnly:true});try{const rows=db.prepare("SELECT d.id,d.alias,d.atk,d.def,d.level,t.name,t.desc FROM datas d JOIN texts t ON d.id=t.id WHERE t.name LIKE '%Pre-Errata%'").all();for(const r of rows){if(wanted.size&&!wanted.has(String(r.id))&&!wanted.has(r.name))continue;const original=byId.get(Number(r.alias));if(!original||!r.desc||original.desc===r.desc)continue;const image=['png','jpg'].map(ext=>path.join(root,'pics',`${r.id}.${ext}`)).find(p=>fs.existsSync(p));found.push({card:{id:r.id,name:r.name,desc:r.desc,type:original.type,race:original.race,attribute:original.attribute,atk:r.atk,def:r.def,level:r.level&255,historicalAlias:r.alias,card_images:[{id:r.id}],provenance:{source:file,readOnly:true}},image});}}finally{db.close();}}
 return found;
}
function readHistoricalLocations(folder,base,requests=[],defaultFolder='C:/ProjectIgnis'){
 const roots=[...new Set([findRoot(defaultFolder),findRoot(folder)].filter(Boolean))],found=[],errors=[];
 for(const root of roots){const remaining=requests.filter(r=>!found.some(i=>String(i.card.id)===String(r)||i.card.name===r));if(requests.length&&!remaining.length)break;try{for(const item of readHistorical(root,base,remaining))if(!found.some(i=>i.card.id===item.card.id))found.push(item);}catch(e){errors.push(e.message);}}
 return {roots,found,errors};
}
module.exports={mergeCards,readSupplement,findRoot,readHistorical,readHistoricalLocations};
