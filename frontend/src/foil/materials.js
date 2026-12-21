// Profile numbers are uniforms, independent of pack odds and rarity ordering.
// title: 0 print, 1 silver, 2 gold, 3 spectral silver, 4 spectral gold
// grain: 0 continuous, 1 diagonal, 2 engraved, 3 satin, 4 orthogonal
export const profiles = {
 'Starlight Rare':[3,4,1,1, .95,0,.24,0],
 'Prismatic Secret Rare':[3,4,1,0, .92,0,.12,0],
 'Ultra Secret Rare':[3,0,1,0, .74,0,0,0],
 'Pharaoh’s Rare':[2,4,1,0, .68,0,.17,0],
 'Secret Pharaoh’s Rare':[3,4,1,0, .68,0,.17,0],
 '10000 Secret Rare':[5,4,1,1, 1,0,.15,0],
 'Extra Secret Rare':[3,1,1,1, 1,0,.09,0],
 'Gold Rare':[2,0,1,1, .72,0,0,0],
 'Premium Gold Rare':[2,0,1,1, .74,0,0,0],
 'Millennium Rare':[0,0,1,1, .54,0,0,0],
 'Millennium Gold Rare':[2,0,1,1, .72,0,0,0],
 'Ghost/Gold Rare':[2,0,1,1, 1,0,.92,1],
 'Gold Secret Rare':[4,1,1,1, .93,0,.08,0],
 'Rare':                        [1,0,0,0, 0,0,0,0],
 'Super Rare':                  [0,0,1,0, .74,0,0,0],
 'Ultra Rare':                  [2,0,1,0, .74,0,0,0],
 'Secret Rare':                 [3,1,1,0, .84,0,0,0],
 'Platinum Secret Rare':        [3,1,1,1, .94,0,.62,0],
 'Collector’s Rare':            [3,2,1,1, .73,.35,.15,0],
 'Ultimate Rare':               [2,3,1,1, .92,1,.48,0],
 'Quarter Century Secret Rare': [4,4,1,1, 1,0,.13,0],
 'Ghost Rare':                  [3,0,0,0, 1,0,.92,1]
};
// The ninth channel describes a separate film laminated over a base print.
// Purely digital grades, distribution labels and unverified finishes use ink.
const film=(base,layer)=>[...(profiles[base]||[0,0,0,0,0,0,0,0]),layer];
const tint=(base,title)=>[title,...profiles[base].slice(1)];
for(const [alias,base] of Object.entries({
 'Holographic Rare':'Ghost Rare','Prismatic Ultimate Rare':'Ultimate Rare',
 'Prismatic Collector’s Rare':'Collector’s Rare','Collectors Prismatic Rare':'Collector’s Rare',
 'Extra Parallel Rare':'Extra Secret Rare'
}))profiles[alias]=profiles[base];
for(const [i,name] of ['red','blue','green','purple','copper','wedgewood'].entries()){
 for(const base of ['Rare','Ultra','Secret']){
  profiles[base+' '+name]=tint(base==='Rare'?base:base+' Rare',6+i);
 }
}
for(const [name,base] of Object.entries({
 'Parallel Rare':null,'Normal Parallel Rare':null,'Rare Parallel Rare':'Rare',
 'Super Parallel Rare':'Super Rare','Ultra Parallel Rare':'Ultra Rare',
 'Secret Parallel Rare':'Secret Rare','Ghost Parallel Rare':'Ghost Rare'
}))profiles[name]=film(base,1);
for(const [name,base] of Object.entries({
 'Parallel Rare':null,'Normal Parallel Rare':null,'Parallel Short Print':null,
 'Rare Parallel Rare':'Rare','Super Parallel Rare':'Super Rare',
 'Ultra Parallel Rare':'Ultra Rare','Secret Parallel Rare':'Secret Rare'
}))profiles['Duel Terminal '+name]=film(base,2);
Object.assign(profiles,{
 'Starfoil Rare':film(null,3),'Shatterfoil Rare':film(null,4),
 'Mosaic Rare':film(null,5),'Platinum Rare':film('Rare',6),
 'Kaiba Corporation Rare':film('Rare',7),'Kaiba Corporation Common Rare':film(null,7),
 'Kaiba Corporation Ultra Rare':film('Ultra Rare',7),
 'Grand Master Rare':film('Starlight Rare',8),
 '20th Secret Rare':tint('Starlight Rare',6),
 'Millennium Ultra Rare':film('Ultra Rare',9),
 'Millennium Secret Rare':film('Prismatic Secret Rare',9),
 'Rush Rare':film('Ultra Rare',10)
});
export function geometry(card) {
 const type=card.type||'';
 return [Number(type.includes('Pendulum')),Number(type.includes('Link')),
   /xyz/i.test(type)?-Number(card.level||0):/Spell|Trap|Link/.test(type)?0:Number(card.level||0),
   Number(/xyz|link|spell card|trap card|skill card/i.test(type))];
}

const clamp=x=>Math.min(1,Math.max(0,x));
// Separable moving average, O(pixels) regardless of neighbourhood size.
function blur(a,w,h,r){
 const b=new Float32Array(a.length),c=new Float32Array(a.length);
 function pass(input,output,rows,n,step,stride){
  for(let j=0;j<rows;j++){
   const k=j*stride;
   let sum=0;
   for(let i=-r;i<=r;i++)sum+=input[k+Math.max(0,i)*step];
   for(let i=0;i<n;i++){
    output[k+i*step]=sum/(2*r+1);
    sum+=input[k+Math.min(n-1,i+r+1)*step]-input[k+Math.max(0,i-r)*step];
   }
  }
 }
 pass(a,b,h,w,1,w);pass(b,c,w,h,w,1);return c;
}

// Estimate foreground from distance to the palette around the illustration,
// structure at two scales and spatial continuity. Depth is a relative cue only.
export function analyse(p,w,h,pend){
 const n=w*h, l=new Float32Array(n), sat=new Float32Array(n);
 const border=new Float32Array(512),bin=new Uint16Array(n);
 const x0=pend ? .068 : .13, y0=.193,y1=pend ? .61 : .696;
 for(let i=0;i<n;i++){
  const r=p[i*4],g=p[i*4+1],b=p[i*4+2],x=(i%w)/w,y=Math.floor(i/w)/h;
  l[i]=(.2126*r+.7152*g+.0722*b)/255;
  sat[i]=(Math.max(r,g,b)-Math.min(r,g,b))/255;
  bin[i]=(r>>5)*64+(g>>5)*8+(b>>5);
  const d=Math.min(x-x0,1-x0-x,y-y0,y1-y);
  if(d>=0&&d<.025)border[bin[i]]++;
 }
 const near=blur(l,w,h,2),wide=blur(l,w,h,9),weight=new Float32Array(n);
 const out=new Uint8ClampedArray(n*4);
 for(let i=0;i<n;i++){
  const contrast=Math.abs(l[i]-near[i]),shape=Math.abs(near[i]-wide[i]);
  const metal=clamp(contrast*2.7+shape*2.3);
  const light=clamp((l[i]-.33)*1.6);
  const distinct=1/(1+border[bin[i]]*.09);
  weight[i]=clamp(.65*distinct+.48*metal+.13*sat[i]);
  out[4*i]=255*clamp(.1+.63*light*(1-.52*sat[i])+.41*metal+.12*wide[i]-.11*sat[i]);
  out[4*i+1]=255*clamp(contrast*3.1+shape*1.35);
 }
 const depth=blur(blur(weight,w,h,4),w,h,3);
 for(let i=0;i<n;i++){
  out[4*i+2]=255*depth[i];
  out[4*i+3]=255*clamp(.5+(depth[i]-.5)*.49+(near[i]-wide[i])*.48+(l[i]-near[i])*.19);
 }
 return out;
}

export function seedFor(card){
 const key=[card.id,card.pulledSetCode||card.set_code||'',card.uid||''].join('/');
 let h=2166136261;
 for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619);
 return ((h^(h>>>16))>>>0)/4294967296;
}
