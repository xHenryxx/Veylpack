const sharp=require('sharp');const terms=require('./terms.json');
const path=require('node:path');
const media=process.env.VEYLPACK_MEDIA;
const metrics=require('./font-metrics.cjs');
const published=process.env.VEYLPACK_PUBLISHED;
const bundled=published&&require('node:fs').existsSync(path.join(published,'card-glyphs.json'))?published:path.join(__dirname,'..','..','public-media');
const fonts=readGlyphs()||require(path.join(bundled,'card-glyphs.json'));
function readGlyphs(){
 try{return JSON.parse(require('node:fs').readFileSync(path.join(media,'card-glyphs.json'),'utf8'));}
 catch{return null;}
}
function fallbackRole(role){
 return role==='FLAVOURTEXT'?'italic':role==='KIND'?'bold':'normal';
}
function fallbackText(text,role){
 return ['NAME','KIND'].includes(role)?String(text).toUpperCase():text;
}
function fallbackSize(size,role){
 return role==='NAME'?size*.77:size;
}

function glyph(font,c){return font.g[c]||font.g[c.normalize('NFD')[0]]||font.g['?'];}
function width(text,size,role){
 if(!fonts?.[role])return metrics.width(fallbackText(text,role),fallbackSize(size,role),fallbackRole(role));
 const font=fonts[role];let n=0;
 for(const c of text)n+=glyph(font,c)[0];
 return n*size/font.em;
}
function ink(text,x,y,size,role,max,color='#090909',gap=0){
 if(!fonts?.[role]){
  const escaped=fallbackText(text,role).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const stretch=Math.min(1,max/Math.max(1,width(text,size,role)+gap*(text.split(' ').length-1)));
  return '<text transform="translate('+x+' '+y+') scale('+stretch+' 1)" font-family="Times New Roman, serif" font-size="'+fallbackSize(size,role)+'" font-weight="'+(role==='KIND'?700:400)+'" font-style="'+(role==='FLAVOURTEXT'?'italic':'normal')+'" word-spacing="'+gap+'" fill="'+color+'">'+escaped+'</text>';
 }
 const font=fonts[role],sy=size/font.em;
 let advance=0,paths='';
 for(const c of text){
  const [step,d]=glyph(font,c);
  if(d)paths+='<path transform="translate('+advance+')" d="'+d+'"/>';
  advance+=step+(c===' '?gap/sy:0);
 }
 const sx=Math.min(sy,max/Math.max(1,advance));
 return '<g transform="translate('+x+' '+y+') scale('+sx+' '+(-sy)+')" fill="'+color+'" stroke="'+color+'" stroke-width="'+(role==='NAME'?2:5)+'" stroke-linejoin="round">'+paths+'</g>';
}
const icons=new Map();
const W=813,H=1185;
const normalize=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim();
const REGIONS={name:{x:54,y:59,w:620,h:71},monster:{x:57,y:892,w:699,h:181},spell:{x:57,y:892,w:699,h:222},pendulum:{x:117,y:745,w:580,h:133}};
// Remove ink only. Unmasked pixels retain the source texture. Local, unmasked
// neighbours fill glyphs; borders, artwork, symbols and ATK/DEF are never redrawn.
function removeInk(raw,region,{light=false,threshold=190,dilate=1}={}){
 const {x,y,w,h}=region,mask=new Uint8Array(w*h),source=raw;let count=0;
 // Scanned, foil and Xyz cards can have much darker text boxes.
 if(!light&&threshold>=180){
  const samples=[];
  for(let j=2;j<h;j+=8)for(let i=2;i<w;i+=8){
   const p=((y+j)*W+x+i)*4;
   samples.push(.2126*raw[p]+.7152*raw[p+1]+.0722*raw[p+2]);
  }
  samples.sort((a,b)=>a-b);
  if(samples.length)threshold=Math.min(threshold,samples[Math.floor(samples.length*.8)]-24);
 }
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const p=((y+j)*W+x+i)*4,l=.2126*source[p]+.7152*source[p+1]+.0722*source[p+2];if(light?l>threshold:l<threshold)mask[j*w+i]=1;}
 const dilated=new Uint8Array(mask);for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(mask[j*w+i])for(let dy=-dilate;dy<=dilate;dy++)for(let dx=-dilate;dx<=dilate;dx++){const xx=i+dx,yy=j+dy;if(xx>=0&&xx<w&&yy>=0&&yy<h)dilated[yy*w+xx]=1;}
 const stride=w+1,integrals=Array.from({length:4},()=>new Float64Array((w+1)*(h+1)));
 for(let j=0;j<h;j++){const row=[0,0,0,0];for(let i=0;i<w;i++){const p=((y+j)*W+x+i)*4;if(!dilated[j*w+i]){for(let k=0;k<3;k++)row[k]+=source[p+k];row[3]++;}for(let k=0;k<4;k++)integrals[k][(j+1)*stride+i+1]=integrals[k][j*stride+i+1]+row[k];}}
 const sum=(k,l,t,r,b)=>integrals[k][b*stride+r]-integrals[k][t*stride+r]-integrals[k][b*stride+l]+integrals[k][t*stride+l];
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(dilated[j*w+i]){let radius=5,n=0,l,t,r,b;while(!n&&radius<=64){l=Math.max(0,i-radius);r=Math.min(w,i+radius+1);t=Math.max(0,j-radius);b=Math.min(h,j+radius+1);n=sum(3,l,t,r,b);radius*=2;}if(!n){
   // A dark frame or heavily printed paragraph can exhaust the local samples.
   l=0;t=0;r=w;b=h;n=sum(3,l,t,r,b);
   if(!n)throw Error('No reliable source background for text');
  }const p=((y+j)*W+x+i)*4;for(let k=0;k<3;k++)raw[p+k]=Math.round(sum(k,l,t,r,b)/n);count++;}
 return count;
}
function wrap(text,max,size,style){const lines=[];for(const paragraph of String(text||'').split(/\r?\n/)){const words=paragraph.trim().split(/\s+/);let line='';for(const word of words){const next=line?line+' '+word:word;if(line&&width(next,size,style)>max){lines.push({text:line,last:false});line=word;}else line=next;}lines.push({text:line,last:true});}return lines;}
function body(text,{x,y,w,h},options={}){
 const style=options.italic?'FLAVOURTEXT':'EFFECT';let size=options.size||26,lines;
 for(;size>=13;size-=.5){lines=wrap(text,w,size,style);if(lines.length*size*1.04<=h)break;}
 if(size<13)throw Error('Translation cannot fit reliably');
 const svg=lines.map((line,i)=>{
  const natural=width(line.text,size,style),words=line.text.split(' '),justify=!line.last&&natural>w*.7&&natural<=w&&words.length>1;
  return ink(line.text,x,y+size*.81+i*size*1.04,size,style,w,'#080808',justify?(w-natural)/(words.length-1):0);
 }).join('');return {svg,size,lines:lines.length};
}
function smallCaps(text,x,y,max,size,color='#090909',bold=false){
 return ink(text,x,y,bold?size:size*1.46,bold?'KIND':'NAME',max,color);
}
function spellKind(raw,card,language,overlays){
 const trap=card.type.includes('Trap');
 const label={it:['Carta Magia','Carta Trappola'],fr:['Carte Magie','Carte Piège'],de:['Zauberkarte','Fallenkarte'],pt:['Carta de Magia','Carta de Armadilha']}[language]?.[Number(trap)];
 if(!label)return;
 const symbol=card.race!=='Normal',end=symbol?667:737;
 removeInk(raw,{x:300,y:149,w:end-300,h:47},{threshold:44,dilate:2});
 const text='['+label+(symbol?'':']'),size=39;
 overlays.push(ink(text,end-5-width(text,size,'KIND'),186,size,'KIND',end-305));
}
function textSections(card,t){if(!card.type?.includes('Pendulum'))return {effect:t.monster_desc||t.desc};if(!card.pend_desc&&!t.pend_desc&&!/Pendulum Effect/i.test(card.desc+' '+t.desc))return {effect:t.monster_desc||t.desc};
 const desc=t.desc||'',parts=desc.split(/\[\s*Monster Effect\s*\]|\[\s*Effetto Mostro\s*\]/i);const pend=t.pend_desc||(parts.length>1?parts[0].replace(/^\[[^\]]+\]/,'').trim():'');const effect=t.monster_desc||(parts.length>1?parts.slice(1).join('\n').trim():'');if(!pend||!effect)throw Error('Unverified Pendulum sections');return {pend,effect};}
async function renderFace({card,translation,sourceBytes,language}){
 if(!translation?.name||typeof translation.desc!=='string'||!translation.desc.trim())throw Error('Missing verified translation');
 const metadata=await sharp(sourceBytes).metadata();if(!metadata.width||Math.abs(metadata.width/metadata.height-W/H)>.025)throw Error('Unrecognized original card geometry');
 const {data:raw}=await sharp(sourceBytes).resize(W,H).ensureAlpha().raw().toBuffer({resolveWithObject:true});const type=card.type||'',spell=/Spell|Trap/.test(type),pend=type.includes('Pendulum'),lightTitle=/Spell|Trap|XYZ|Xyz|Link/.test(type);const text=textSections(card,translation),overlays=[],edited=[];const term=key=>terms[key]?.[language]||key;
 if(normalize(translation.name)!==normalize(card.name)){removeInk(raw,REGIONS.name,{light:lightTitle,threshold:lightTitle?210:35,dilate:2});overlays.push(smallCaps(translation.name,60,117,612,66,lightTitle?'#f5f2e9':'#080808'));edited.push(REGIONS.name);}
 const field=spell?REGIONS.spell:REGIONS.monster;removeInk(raw,field);edited.push(field);
 if(spell)spellKind(raw,card,language,overlays);
 else {const types=(card.typeline||[card.race,...type.replace(' Monster','').split(' ')]).filter(Boolean).map(term);overlays.push(smallCaps('['+types.join('/')+']',61,918,690,28,'#070707',true));}
 const layout=body(text.effect,{x:61,y:spell?897:927,w:689,h:spell?211:143},{italic:type==='Normal Monster'||type==='Pendulum Normal Monster',size:26});overlays.push(layout.svg);
 if(pend&&text.pend){removeInk(raw,REGIONS.pendulum,{threshold:185});edited.push(REGIONS.pendulum);overlays.push(body(text.pend,{x:124,y:751,w:565,h:119},{size:25}).svg);}
 const overlay=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g fill="#080808">${overlays.join('')}</g></svg>`);
 const layers=[{input:overlay}];
 const attribute=spell?(type.includes('Spell')?'SPELL':'TRAP'):card.attribute;
 if(['it','fr','de','pt'].includes(language)&&['WIND','WATER','EARTH','FIRE','DARK','LIGHT','DIVINE','SPELL','TRAP'].includes(attribute)){
  const custom=media&&path.join(media,'attributes',language,attribute+'.png');
  const file=custom&&require('node:fs').existsSync(custom)?custom:path.join(bundled,'attributes',language,attribute+'.png');
  if(file&&require('node:fs').existsSync(file)){
  // Rebuild the title plate under the transparent margins of the new icon.
  // Interpolate between clear strips on either side of the old medallion.
  for(let y=49;y<=131;y++)for(let x=676;x<=759;x++){
   const dx=(x-718)/42,dy=(y-90)/42;
   if(dx*dx+dy*dy>1.04 && !(y<72 && x>683 && x<753))continue;
   const mix=(x-675)/85;
   for(let c=0;c<3;c++){
    const left=raw[4*(y*W+675)+c],right=raw[4*(y*W+761)+c];
    raw[4*(y*W+x)+c]=Math.round(left*(1-mix)+right*mix);
   }
  }
  if(!icons.has(file)){
  const bytes=await require('node:fs/promises').readFile(file);
  const icon=sharp(bytes).resize(79,79,{fit:'fill'});
  const input=await icon.png().toBuffer();
  icons.set(file,input);
  }
  layers.push({input:icons.get(file),left:679,top:51});
  } else {
   const translated=term(attribute);
   const name=String(translated).replace(/[^\p{L} -]/gu,'').toUpperCase();
   if(name&&name!==attribute){
    const text=ink(name,3,14,13,'KIND',69,'white');
    layers.push({input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="75" height="19"><rect width="75" height="19" rx="8" fill="#17172d"/>'+text+'</svg>'),left:681,top:53});
   }
  }
 }
 require('../print-band.cjs')(raw,{width:W,height:H,channels:4});
 const composed=await sharp(raw,{raw:{width:W,height:H,channels:4}}).composite(layers).raw().toBuffer();const image=await sharp(composed,{raw:{width:W,height:H,channels:4}}).resize(650,948).webp({quality:94,effort:1}).toBuffer();return {image,edited,fontSize:layout.size};
}
module.exports={renderFace,removeInk,body,smallCaps,REGIONS};
