'use strict';
const sharp=require('sharp');
const {body,smallCaps}=require('../desktop/localization/card-face-renderer.cjs');
// Speed Duel skills have a blue title across the entire width, no attribute
// medallion and no ATK/DEF row. Locate the pale text well on the actual scan.
module.exports=async function skill(source,card,row,language){
 const raw={width:813,height:1185,channels:4};
 const data=await sharp(source).resize(813,1185,{fit:'fill'}).ensureAlpha().raw().toBuffer();
 const luma=(x,y)=>{const i=4*(y*813+x);return (data[i]+2*data[i+1]+data[i+2])/4;};
 function light(y){
  let n=0;
  for(let x=58;x<755;x+=4)if(luma(x,y)>148)n++;
  return n>90;
 }
 let top=839,bottom=1148;
 while(top<930&&!light(top))top++;
 while(bottom>1080&&!light(bottom))bottom--;
 if(bottom-top<154)throw Error('Unknown Skill panel');
 const overlays=[];
 if(row.name!==card.name){
  // Maintain the printed gradient by sampling above and below the lettering.
  for(let x=40;x<769;x++)for(let y=55;y<121;y++)for(let k=0;k<3;k++){
   const at=r=>data[(r*813+x)*4+k];
   data[(y*813+x)*4+k]=Math.round(at(54)+(at(121)-at(54))*(y-54)/67);
  }
  overlays.push(smallCaps(row.name,52,111,701,61,'#f8f6f1'));
 }
 const from=top+4,to=bottom-4;
 for(let y=from;y<=to;y++){
  const color=[0,1,2].map(k=>{
   const samples=[];
   for(let x=56;x<=755;x+=5)samples.push(data[(813*y+x)*4+k]);
   return samples.sort((a,b)=>a-b)[110];
  });
  for(let x=42;x<=771;x++)for(let k=0;k<3;k++)data[4*(y*813+x)+k]=color[k];
 }
 const label={it:'Abilità',fr:'Compétence',de:'Fähigkeit',pt:'Habilidade'}[language];
 overlays.push(smallCaps('['+[card.race,label].filter(Boolean).join('/')+']',56,from+30,694,29,'#080808',true));
 overlays.push(body(row.desc,{x:56,y:from+42,w:696,h:to-from-47},{size:26}).svg);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="813" height="1185">'+overlays.join('')+'</svg>';
 return sharp(data,{raw}).composite([{input:Buffer.from(svg)}]).raw().toBuffer();
};
