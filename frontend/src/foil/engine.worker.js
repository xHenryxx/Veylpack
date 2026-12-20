import {materialMap} from './mapStore';
import { analyse, profiles } from './materials';
import fragment from './optics.frag?raw';

const surface=new OffscreenCanvas(2,2);
const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:false,premultipliedAlpha:false});
const cache=new Map();
const resident=new Map();
let bytes=0,compact=false;
const locations=new Map();
function loc(n){if(!locations.has(n))locations.set(n,gl.getUniformLocation(program,n));return locations.get(n)}
let program,active,stamp,disabled=false;
surface.addEventListener('webglcontextlost',event=>{event.preventDefault();disabled=true;});
surface.addEventListener('webglcontextrestored',()=>{disabled=false;locations.clear();program=null;active=null;resident.clear();bytes=0;});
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
 stamp=texture(2,'stamp');
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,marks);
 gl.generateMipmap(gl.TEXTURE_2D);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
}
let marks;
const W=288,H=420;
const scratch=new OffscreenCanvas(W,H),ctx=scratch.getContext('2d',{willReadFrequently:true});
async function prepare(key,blob,layout,reduced){
 const bitmap=await createImageBitmap(blob,reduced?{resizeWidth:420,resizeQuality:'high'}:{});
 ctx.drawImage(bitmap,0,0,W,H);
 const pixels=ctx.getImageData(0,0,W,H).data;
 const maps=await materialMap(pixels,layout[0],()=>analyse(pixels,W,H,layout[0]));
 // Bounded LRU, including all artwork alternatives and languages.
 while(cache.size>=(compact?20:48)){
  const first=cache.keys().next().value;
  cache.get(first).bitmap.close();cache.delete(first);
 }
 cache.set(key,{bitmap,maps});
}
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
  }else{
   const size=entry.bitmap.width*entry.bitmap.height*5.34+W*H*4;
   while(resident.size && bytes+size>(compact?64:128)*1024*1024){
    const [old,t]=resident.entries().next().value;
    gl.deleteTexture(t.face);gl.deleteTexture(t.field);
    resident.delete(old);bytes-=t.size;
   }
   const face=texture(0,'face');
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,entry.bitmap);
   gl.generateMipmap(gl.TEXTURE_2D);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   const field=texture(1,'field');
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(entry.maps.buffer));
   pair={face,field,size};bytes+=size;
  }
  resident.set(key,pair);
  active=key;
 }

 const variants=['Quarter Century Secret Rare','10000 Secret Rare','Pharaoh’s Rare','Secret Pharaoh’s Rare','Millennium Rare','Millennium Gold Rare','Gold Rare','Premium Gold Rare','Ghost/Gold Rare','Gold Secret Rare','Extra Secret Rare'];
 gl.uniform1i(loc('variant'),variants.indexOf(rarity)+1);
 gl.uniform1f(loc('offsetU'),seed);
 gl.uniform4fv(loc('layoutInfo'),layout);
 gl.uniform4fv(loc('profile'),material.slice(0,4));gl.uniform4fv(loc('response'),material.slice(4,8));
 gl.uniform1i(loc("coating"),material[8]||0);
 gl.uniform2fv(loc('tilt'),tilt);gl.uniform2f(loc('resolution'),width,height);
 gl.drawArrays(gl.TRIANGLES,0,3);
 return surface.transferToImageBitmap();
}

// Reduced, software-only path keeps title, foil and Ghost responsive.
const inks=[[1,.14,.12],[.08,.36,1],[.08,.83,.44],[.71,.19,.95],[1,.52,.24],[.34,.62,.89]];
function software({bitmap,maps},layout,profile,[tx,ty]){
 ctx.drawImage(bitmap,0,0,W,H);
 const frame=ctx.getImageData(0,0,W,H),a=frame.data;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=(y*W+x)*4,u=x/W,v=y/H;
  const title=u>.07&&u<.827&&v>.05&&v<.108;
  const art=v>.182&&v<(layout[0]?.62:.704)&&Math.abs(u-.5)<(layout[0]?.43:.38);
  const light=(a[i]+a[i+1]+a[i+2])/765;
  const angle=(u+tx)*2+(v+ty)*5;
  if(title&&profile[0]&&(layout[3]?light>.72:light<.22)){
   const gold=profile[0]===2||profile[0]===4;
   const val=177+75*Math.cos(angle*2);
   a[i]=val;a[i+1]=val*(gold?.78:1);a[i+2]=val*(gold?.34:1);
   if(profile[0]>=6)for(let j=0;j<3;j++)a[i+j]=val*inks[profile[0]-6][j];
  }else if(art&&profile[4]){
   const k=profile[1],t=maps[i]/255;
   const grain=k===1?(x+y)%3===0:k===4?(x%3===0||y%3===0):k===2?((x*13+y*7)%11===0):false;
   for(let j=0;j<3;j++){
    const tint=125+110*Math.cos(angle-j*2.094);
    a[i+j]=profile[7]?195+(light-.5)*(115+110*Math.sin(angle))+.2*tint:
      a[i+j]+(tint-a[i+j])*t*(grain?.82:.35)+profile[5]*(maps[i+3]-127)*.7;
   }
  }else if(profile[8]&&v<.75){
   for(let j=0;j<3;j++)a[i+j]+=(.5+.5*Math.cos(angle-j*2.094))*(8+20*Math.sin(x+y+angle)**2);
  }else a[i+3]=0;
 }
 ctx.putImageData(frame,0,0);return scratch.transferToImageBitmap();
}
self.onmessage=async({data})=>{
 if(data.marks){marks=data.marks;return;}
 const {id,blob,width,height,layout,rarity,tilt}=data;
 compact=data.compact;
 const reduced=compact&&width<=350;
 const key=(reduced?'thumb:':'full:')+data.key;
 try{
  if(!cache.has(key)){
   if(!blob)return postMessage({id,need:true});
   await prepare(key,blob,layout,reduced);
  }
  const entry=cache.get(key);cache.delete(key);cache.set(key,entry);
  let bitmap;
  if(gl&&!disabled&&!gl.isContextLost()){
   try{bitmap=gpu(entry,key,width,height,layout,profiles[rarity],tilt,rarity,data.seed);}
   catch(error){disabled=true;console.warn('Material shader unavailable',error);}
  }
  const useGPU=!!bitmap;
  bitmap??=software(entry,layout,profiles[rarity],tilt,rarity,data.seed);
  postMessage({id,bitmap,backend:useGPU?'webgl2':'cpu'},[bitmap]);
 }catch(e){postMessage({id,error:String(e)});}
};
