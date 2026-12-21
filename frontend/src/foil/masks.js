// Coordinates refer to the unscaled 813 × 1185 print. Do this once per face,
// before downsizing thumbnails, so narrow serifs don't depend on zoom or tilt.
export const titleBox=[54,59,620,70];
const [,,width,height]=titleBox;
export function titleMask(rgba,light){
 const n=width*height,ink=new Uint8Array(n),distance=new Uint8Array(n);
 // Scanned regional prints sometimes use a different ink than the
 // standard frame (including white, or yellow on an orange background).
 let black=0,white=0,gold=0;
 for(let k=0;k<rgba.length;k+=4){
  const r=rgba[k],g=rgba[k+1],b=rgba[k+2];
  if(Math.max(r,g,b)<58)black++;
  if(Math.min(r,g,b)>210)white++;
  if(r>187&&g>167&&b<142&&r-b>68)gold++;
 }
 // A white Synchro frame can occupy most of the plate. It is the
 // substrate, never evidence of light lettering in its own right.
 const yellow=black<1200&&gold>180&&gold<.4*n&&gold>white*1.6&&gold>black*1.6;
 if(!light&&black<1200&&white>350&&white<.4*n&&(black<450||white>black*2))light=true;
 const outline=!light&&black<200&&white>.4*n;
 // Distance from the printed ink in the least matching colour channel.
 // A dark red vein or bright cyan fleck is not neutral black or white.
 for(let i=0,k=0;i<n;i++,k+=4){
  const r=rgba[k],g=rgba[k+1],b=rgba[k+2];
  distance[i]=yellow?Math.max(255-r,255-g,b-78):light?255-Math.min(r,g,b):Math.max(r,g,b);
 }
 const candidates=new Uint8Array(n);
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const i=y*width+x,value=distance[i];
  if(value>=144)continue;
  const left=Math.max(0,x-6),right=Math.min(width-1,x+6);
  const top=Math.max(0,y-6)*width,bottom=Math.min(height-1,y+6)*width;
  const paper=Math.max(distance[y*width+left],distance[y*width+right],
    distance[top+x],distance[bottom+x],distance[top+left],distance[top+right],
    distance[bottom+left],distance[bottom+right]);
  const coverage=(paper-value)/Math.max(80,paper-12);
  if(coverage>.18)candidates[i]=Math.round(255*Math.min(1,(coverage-.18)/.77,(144-value)/56));
 }
 // Grow antialiased edges only when attached to a coherent stroke. Keep
 // punctuation and diacritics, but reject isolated grain and flat bevels.
 const component=new Int32Array(n);
 let covered=0;
 for(let i=0;i<n;i++){
  if(!candidates[i])continue;
  let end=1,strong=0,minY=height,maxY=0;
  component[0]=i;ink[i]=candidates[i];candidates[i]=0;
  for(let j=0;j<end;j++){
   const k=component[j],y=Math.floor(k/width);
   if(ink[k]>=(outline?76:127)&&distance[k]<(outline?118:85))strong++;
   minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   for(let v=k-width;v<=k+width;v+=width)for(let p=v-1;p<=v+1;p++){
    if(!candidates[p])continue;
    ink[p]=candidates[p];candidates[p]=0;component[end++]=p;
   }
  }
  if(strong<3||end<6||maxY-minY<2||maxY-minY>=height-4)for(let j=0;j<end;j++)ink[component[j]]=0;
  else covered+=end;
 }
 // A patterned reverse or full-bleed illustration is not a title plate.
 if(covered>n*.45||black>n*.42&&!light||!coherentTitle(ink))ink.fill(0);
 return ink;
}

// Avoid coating pieces of an illustration on borderless or misaligned
// scans. A printed name starts on the left, its words are separated by
// less than one line height and it stays inside the top and bottom bevels.
function coherentTitle(ink){
 const occupied=new Uint8Array(width);
 let top=0,bottom=0,gap=0;
 for(let i=0;i<ink.length;i++)if(ink[i]){
  occupied[i%width]=1;
  if(i<width*4)top++;
  if(i>=width*(height-4))bottom++;
 }
 if(top>=12&&bottom>=12)return false;
 for(const column of occupied){
  if(!column){gap++;continue;}
  if(gap>height)return false;
  gap=0;
 }
 return true;
}

// A transparent guard band on each isolated layer keeps minified text-box
// stamps inside the print. No mip level ever sees another watermark.
export const stampSize=1024,guard=16;
export function stampTile(ctx,atlas,layer){
 ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
 ctx.drawImage(atlas,(layer%2)*stampSize,Math.floor(layer/2)*stampSize,
   stampSize,stampSize,guard,guard,stampSize,stampSize);
}
