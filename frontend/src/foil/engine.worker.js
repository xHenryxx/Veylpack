import {studio} from '../opening/render';
import {titleBox,titleMask,stampSize,guard,stampTile} from './masks';
import {materialMap} from './mapStore';
import { analyse, profiles } from './materials';
import fragment from './optics.frag?raw';

const surface=new OffscreenCanvas(2,2);
let gl,config={},budget=128,capacity=32;
const loading=new Map();
function configure(device){
 config=device;
 const powerPreference=device.preference==='low-power'?'low-power':device.preference==='high-performance'?'high-performance':'default';
 gl=surface.getContext('webgl2',{powerPreference,alpha:true,antialias:false,depth:false,premultipliedAlpha:false});
 const debug=gl?.getExtension('WEBGL_debug_renderer_info');
 const name=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER)||'CPU';
 // Never borrow a budget from an idle adapter on a hybrid laptop.
 const memory=device.memory?.find(m=>name.toLowerCase().includes(m.name.toLowerCase()))?.mb;
 const discrete=memory>=2048&&!/UHD|Iris|SwiftShader|Intel\(R\) HD|llvmpipe/i.test(name);
 const ram=device.ramMB||4096;
 budget=discrete?Math.min(640,Math.floor(ram/36),Math.floor(memory*.083)):ram>=12000?192:ram>=8000?144:96;
 capacity=Math.max(16,Math.min(40,Math.floor(ram/512)));
 postMessage({device:name,budget});
}
const cache=new Map();
const resident=new Map();
let bytes=0,compact=false,uploaded=0;
const locations=new Map();
function loc(n){if(!locations.has(n))locations.set(n,gl.getUniformLocation(program,n));return locations.get(n)}
let program,active,stamp,disabled=false;
surface.addEventListener('webglcontextlost',event=>{event.preventDefault();disabled=true;});
surface.addEventListener('webglcontextrestored',()=>{scene=null;disabled=false;locations.clear();program=null;active=null;resident.clear();bytes=0;});
function shader(type,src){
 const s=gl.createShader(type);
 gl.shaderSource(s,src);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
 return s;
}
function texture(unit,name){
 const tex=gl.createTexture();
 gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);
 for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 gl.uniform1i(loc(name),unit);
 return tex;
}
function init(){
 locations.clear();
 program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,`#version 300 es
 void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`));
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const size=stampSize+2*guard;
 const canvas=new OffscreenCanvas(size,size);
 const tiles=canvas.getContext('2d',{willReadFrequently:true});
 stamp=gl.createTexture();
 gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D_ARRAY,stamp);
 gl.uniform1i(loc('stamp'),2);
 gl.uniform2f(loc('tile'),stampSize/size,guard/size);
 gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1+Math.floor(Math.log2(size)),gl.RGBA8,size,size,4);
 for(let layer=0;layer<4;layer++){
  stampTile(tiles,marks,layer);
  const rgba=tiles.getImageData(0,0,size,size).data;
  // Only the 10000 relief samples colour. Filter its grain in premultiplied space.
  if(layer===1)for(let k=0;k<rgba.length;k+=4)rgba[k]=rgba[k]*rgba[k+3]/255;
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,size,size,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(rgba.buffer));
 }
 gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
 gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
}
const [bx,by,bw,bh]=titleBox;
const plate=new OffscreenCanvas(bw,bh).getContext('2d',{willReadFrequently:true});
function glyphs(bitmap,light){
 const x=bitmap.width/813,y=bitmap.height/1185;
 plate.drawImage(bitmap,bx*x,by*y,bw*x,bh*y,0,0,bw,bh);
 return titleMask(plate.getImageData(0,0,bw,bh).data,light);
}
let marks;
const W=288,H=420;
const scratch=new OffscreenCanvas(W,H),ctx=scratch.getContext('2d',{willReadFrequently:true});
const packed=new OffscreenCanvas(256,896).getContext('2d',{willReadFrequently:true});
async function decodeField(field){
 const bitmap=await createImageBitmap(new Blob([field],{type:'image/jpeg'}));
 packed.drawImage(bitmap,0,0);bitmap.close();
 const planes=packed.getImageData(0,0,256,896).data;
 const maps=new Uint8Array(W*H*4),stride=256*224*4;
 for(let y=0;y<224;y++)for(let x=0;x<256;x++){
  const i=(y*256+x)*4,j=((y+76)*W+x+16)*4;
  maps[j]=planes[i];maps[j+1]=planes[i+stride];
  maps[j+2]=planes[i+stride*2];maps[j+3]=planes[i+stride*3];
 }
 return maps;
}
async function prepare(key,blob,layout,reduced){
 const resize={resizeWidth:reduced,resizeQuality:'high'};
 const direct=reduced&&blob.ink;
 const [source,field]=await Promise.all([createImageBitmap(blob.image,direct?resize:{}),blob.field&&decodeField(blob.field)]);
 const ink=blob.ink||glyphs(source,layout[3]);
 // The target width already includes DPR. Keep oversampling for mipmaps,
 // with separate full-size textures for the inspector and large previews.
 const bitmap=reduced&&!direct?await createImageBitmap(source,resize):source;
 if(bitmap!==source)source.close();
 let maps=field;
 if(!maps){
  // Independent imports and legacy profiles only.
  ctx.drawImage(bitmap,0,0,W,H);
  const pixels=ctx.getImageData(0,0,W,H).data;
  maps=await materialMap(pixels,layout[0],()=>analyse(pixels,W,H,layout[0]));
 }
 while(cache.size>=(compact?Math.min(24,capacity):capacity)){
  const first=cache.keys().next().value;
  cache.get(first).bitmap.close();cache.delete(first);
 }
 cache.set(key,{bitmap,maps,ink});
}
const variants=['Quarter Century Secret Rare','10000 Secret Rare','Pharaoh’s Rare','Secret Pharaoh’s Rare','Millennium Rare','Millennium Gold Rare','Gold Rare','Premium Gold Rare','Ghost/Gold Rare','Gold Secret Rare','Extra Secret Rare'];
const uniforms=new Map(Object.values(profiles).map(p=>[p,[new Float32Array(p.slice(0,4)),new Float32Array(p.slice(4,8))]]));
function gpu(entry,key,width,height,layout,material,tilt,rarity,seed){
 if(!program)init();
 if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
 gl.viewport(0,0,width,height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
 if(active!==key){
  // Reuse mipmaps as idle animation cycles through visible prints.
  let pair=resident.get(key);
  if(pair){
   resident.delete(key);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,pair.face);
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,pair.field);
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,pair.title);
  }else{
   const size=entry.bitmap.width*entry.bitmap.height*5.34+W*H*4+entry.ink.byteLength*1.34;
   while(resident.size && bytes+size>budget*1024*1024){
    const [old,t]=resident.entries().next().value;
    gl.deleteTexture(t.face);gl.deleteTexture(t.field);gl.deleteTexture(t.title);
    resident.delete(old);bytes-=t.size;
   }
   const face=texture(0,'face');
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,entry.bitmap);
   gl.generateMipmap(gl.TEXTURE_2D);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   const field=texture(1,'field');
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(entry.maps.buffer));
   const title=texture(3,'titleInk');
   gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,bw,bh,0,gl.RED,gl.UNSIGNED_BYTE,entry.ink);
   gl.generateMipmap(gl.TEXTURE_2D);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   pair={face,field,title,size};bytes+=size;
   uploaded=entry.bitmap.width*entry.bitmap.height*4+entry.maps.byteLength+entry.ink.byteLength;
  }
  resident.set(key,pair);
  active=key;
 }

 gl.uniform1i(loc('variant'),variants.indexOf(rarity)+1);
 gl.uniform1f(loc('offsetU'),seed);
 gl.uniform4fv(loc('layoutInfo'),layout);
 const [profile,response]=uniforms.get(material);
 gl.uniform4fv(loc('profile'),profile);gl.uniform4fv(loc('response'),response);
 gl.uniform1i(loc("coating"),material[8]||0);
 gl.uniform2fv(loc('tilt'),tilt);gl.uniform2f(loc('resolution'),width,height);
 gl.drawArrays(gl.TRIANGLES,0,3);
 return surface.transferToImageBitmap();
}

// Reduced, software-only path keeps title, foil and Ghost responsive.
const inks=[[1,.14,.12],[.08,.36,1],[.08,.83,.44],[.71,.19,.95],[1,.52,.24],[.34,.62,.89]];
const smallStamps=new Map(),brass=[1,.78,.34],silver=[1,1,1];
function softwareStamp(rarity){
 const layer=rarity==='Quarter Century Secret Rare'?0:rarity==='10000 Secret Rare'?1:-1;
 if(layer<0)return null;
 if(!smallStamps.has(layer)){
  const w=Math.round((layer?390:154)*W/813),h=Math.round((layer?119:161)*H/1185);
  const c=new OffscreenCanvas(w,h).getContext('2d');
  c.imageSmoothingQuality='high';
  c.drawImage(marks,layer*stampSize,0,stampSize,stampSize,0,0,w,h);
  smallStamps.set(layer,{w,h,left:Math.round(405*W/813-w/2),top:Math.round(1000*H/1185-h/2),
    data:c.getImageData(0,0,w,h).data});
 }
 return smallStamps.get(layer);
}
function software({bitmap,maps,ink},layout,profile,[tx,ty],rarity){
 const mark=softwareStamp(rarity);
 const millennium=rarity==='Millennium Rare'||rarity==='Millennium Gold Rare'||profile[8]===9;
 if(millennium&&!smallStamps.has(3)){
  const c=new OffscreenCanvas(W,H).getContext('2d');
  c.imageSmoothingQuality='high';
  c.drawImage(marks,3*stampSize,0,stampSize,stampSize,0,0,W,H);
  smallStamps.set(3,c.getImageData(0,0,W,H).data);
 }
 const glyphs=millennium&&smallStamps.get(3);
 ctx.drawImage(bitmap,0,0,W,H);
 const frame=ctx.getImageData(0,0,W,H),a=frame.data;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=(y*W+x)*4,u=x/W,v=y/H;
  const px=Math.floor((x+.5)*813/W-bx),py=Math.floor((y+.5)*1185/H-by);
  const title=px>=0&&px<bw&&py>=0&&py<bh;
  const art=v>.182&&v<(layout[0]?.62:.704)&&Math.abs(u-.5)<(layout[0]?.43:.38);
  const light=(a[i]+a[i+1]+a[i+2])/765;
  const angle=(u+tx)*2+(v+ty)*5;
  const rules=u>.069&&u<.932&&v>.753&&v<.941||layout[0]&&u>.143&&u<.857&&v>.629&&v<.738;
  const coverage=title&&profile[0]?ink[py*bw+px]:0;
  if(coverage){
   const gold=profile[0]===2||profile[0]===4;
   const val=177+75*Math.cos(angle*2);
   const color=profile[0]>=6?inks[profile[0]-6]:gold?brass:silver;
   for(let j=0;j<3;j++)a[i+j]+=(val*color[j]-a[i+j])*coverage/255;
  }else if(mark&&x>=mark.left&&x<mark.left+mark.w&&y>=mark.top&&y<mark.top+mark.h){
   const j=((y-mark.top)*mark.w+x-mark.left)*4;
   a[i+3]=light<.55?0:mark.data[j+3]*(.28+.18*Math.cos(angle));
   const shade=mark.data[j]*.78;
   a[i]=shade;a[i+1]=shade*.88;a[i+2]=shade*.78;
  }else if((art||profile[3]&&!rules)&&profile[4]){
   const k=profile[1],t=art?maps[i]/255:.45;
   const grain=k===1?(x+y)%3===0:k===4?(x%3===0||y%3===0):k===2?((x*13+y*7)%11===0):false;
   for(let j=0;j<3;j++){
    const tint=125+110*Math.cos(angle-j*2.094);
    a[i+j]=profile[7]?195+(light-.5)*(115+110*Math.sin(angle))+.2*tint:
      a[i+j]+(tint-a[i+j])*t*(grain?.82:.35)+profile[5]*(maps[i+3]-127)*.7;
   }
  }else if(profile[8]&&v<.75){
   for(let j=0;j<3;j++)a[i+j]+=(.5+.5*Math.cos(angle-j*2.094))*(8+20*Math.sin(x+y+angle)**2);
  }else if(!millennium)a[i+3]=0;
  // Laminate the complete print, including the lettering and pale paper, last.
  if(millennium){
   const strength=(.36+.19*Math.cos(angle))*(rules?.21+.19*light:.86);
   const grain=(((x*37+y*113+x*y*7)%41)-20)*strength;
   for(let j=0;j<3;j++)a[i+j]+=grain+(165+105*Math.cos(angle-j*2.094)-a[i+j])*glyphs[i+3]/255*strength;
  }
 }
 ctx.putImageData(frame,0,0);return scratch.transferToImageBitmap();
}
let frames;
async function render(data){
 const {id,blob,width,height,layout,rarity,tilt}=data;
 compact=data.compact;
 const reduced=data.reduced;
 const key=(reduced||'full')+':'+data.key;
 try{
  if(!cache.has(key)&&!(program&&!disabled&&resident.has(key))){
   if(!loading.has(key)){
    if(!blob)return postMessage({id,need:true});
    loading.set(key,prepare(key,blob,layout,reduced).finally(()=>loading.delete(key)));
   }
   await loading.get(key);
  }
  const entry=cache.get(key);
  if(entry){cache.delete(key);cache.set(key,entry);}
  let bitmap;
  uploaded=0;
  if(gl&&!disabled&&!gl.isContextLost()){
   try{bitmap=gpu(entry,key,width,height,layout,profiles[rarity],tilt,rarity,data.seed);}
   catch(error){disabled=true;console.warn('Material shader unavailable',error);}
  }
  const useGPU=!!bitmap;
  if(!bitmap&&!entry)return postMessage({id,need:true});
  bitmap??=software(entry,layout,profiles[rarity],tilt,rarity,data.seed);
  if(useGPU&&entry){entry.bitmap.close();cache.delete(key);}
  const frame={id,bitmap,uploaded,residentMiB:Math.round(bytes/1048576),backend:useGPU?'webgl2':'cpu'};
  if(frames)frames.push(frame);
  else postMessage(frame,[bitmap]);
 }catch(e){postMessage({id,error:String(e)});}
};

let scene,generation=0;
async function stage(data){
 const {id,op}=data;
 try{
  if(op==='release'){
   generation++;scene?.release();return;
  }
  if(!gl||gl.isContextLost())throw Error('WebGL2 unavailable');
  scene??=studio(gl,surface,budget);
  if(op==='frame'){
   const bitmap=scene.draw(data);
   postMessage({stage:id,bitmap},[bitmap]);return;
  }
  if(op==='load'){
   const ticket=++generation;
   let changed=false;
   await Promise.all(data.surfaces.map(async(item,i)=>{
    let bitmap;
    try{
     if(item.bytes)bitmap=await createImageBitmap(new Blob([item.bytes])).catch(()=>null);
     if(ticket===generation)changed=scene.upload(bitmap,item.key,i,item.face)||changed;
    }finally{bitmap?.close();}
   }));
   if(ticket!==generation)return;
   if(changed)scene.finish();
  }
  postMessage({stage:id,ok:true});
 }catch(error){postMessage({stage:id,error:String(error)});}
 finally{
  if(gl&&!gl.isContextLost()){
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);
   gl.useProgram(program||null);gl.activeTexture(gl.TEXTURE0);
  }
 }
}
self.onmessage=({data})=>{
 if(data.stage){stage(data.stage);return;}
 if(data.marks){
  marks=data.marks;
  configure(data.hardware||{});
  if(gl)try{init();}catch(e){disabled=true;console.warn(e);}
  return;
 }
 if(data.batch){
  // Cached frames finish synchronously. Asynchronous decodes reply independently.
  frames=[];
  for(const item of data.batch)render(item);
  if(frames.length)postMessage({frames},frames.map(f=>f.bitmap));
  frames=null;
 }
 else render(data);
};
