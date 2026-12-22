import {Assembly,stride} from './models.mjs';
import vertex from './surface.vert?raw';
import fragment from './surface.frag?raw';

// One instanced draw per mesh type. The default framebuffer stays depthless
// for the 2D foil pipeline. A private depth buffer lives only during a show.
function mesh(gl,film,quality,bytes){
 const vertices=[],indices=[];
 if(film){
  const w=quality?72:38,h=quality?44:22;
  for(let y=0;y<=h;y++)for(let x=0;x<=w;x++){
   vertices.push(x/w-.5,y/h-.5,0,0,0,1);
   const i=y*(w+1)+x;
   if(x<w&&y<h)indices.push(i,i+1,i+w+1,i+w+1,i+1,i+w+2);
  }
 }else{
  const path=quality?[-.5,-.485,-.448,.448,.485,.5]:[-.5,-.47,.47,.5];
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
   const start=vertices.length/6;
   for(const v of path)for(const u of path){
    const p=[0,0,0],n=[0,0,0];
    n[axis]=sign;p[axis]=sign*.5;p[(axis+1)%3]=u;p[(axis+2)%3]=v;
    vertices.push(...p,...n);
   }
   for(let y=0;y<path.length-1;y++)for(let x=0;x<path.length-1;x++){
    const i=start+y*path.length+x,j=i+path.length;
    indices.push(i,i+1,j,j,i+1,j+1);
   }
  }
 }
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 function upload(target,data,usage=gl.STATIC_DRAW){
  const buffer=gl.createBuffer();gl.bindBuffer(target,buffer);gl.bufferData(target,data,usage);return buffer;
 }
 function attribute(i,n,offset,step,divisor){
  gl.enableVertexAttribArray(i);
  gl.vertexAttribPointer(i,n,gl.FLOAT,false,step*4,offset*4);
  gl.vertexAttribDivisor(i,divisor);
 }
 upload(gl.ARRAY_BUFFER,new Float32Array(vertices));
 upload(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices));
 attribute(0,3,0,6,0);attribute(1,3,3,6,0);
 const instances=upload(gl.ARRAY_BUFFER,bytes,gl.DYNAMIC_DRAW);
 for(let i=0;i<4;i++)attribute(i+2,3,i*3,stride,1);
 for(let i=0;i<3;i++)attribute(i+6,4,12+4*i,stride,1);
 gl.bindVertexArray(null);
 return (data,count)=>{
  if(!count)return;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,count*stride);
  gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0,count);
 };
}
export function studio(gl,surface,budget){
 const assembly=new Assembly(),rich=budget>=192;
 const program=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
  gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const errors=gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s));
  throw Error(errors.join(' ')+gl.getProgramInfoLog(program));
 }
 const film=gl.getUniformLocation(program,'film'),detail=gl.getUniformLocation(program,'rich');
 const sampler=gl.getUniformLocation(program,'prints');
 const boxes=mesh(gl,false,rich,assembly.boxes.byteLength),sheets=mesh(gl,true,rich,assembly.sheets.byteLength);
 const textures=new Map(),edges=new Float32Array(40),corners=gl.getUniformLocation(program,'corners[0]');
 let array,depth,colour,target,W,H,canvas,ctx;
 const tw=rich?576:352,th=rich?768:480;
 function clearTarget(){
  gl.deleteFramebuffer(target);gl.deleteRenderbuffer(depth);gl.deleteRenderbuffer(colour);
  target=depth=colour=null;
 }
 function release(){
  if(target)clearTarget();
  gl.deleteTexture(array);array=null;
  textures.clear();canvas=ctx=null;
 }
 function begin(){
  gl.activeTexture(gl.TEXTURE4);
  if(!array){
   array=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,array);
   gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1+Math.floor(Math.log2(th)),gl.RGBA8,tw,th,5);
   for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D_ARRAY,a,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   canvas=new OffscreenCanvas(tw,th);ctx=canvas.getContext('2d',{alpha:true});
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,array);
 }
 function upload(bitmap,key,layer,face){
  if(textures.get(layer)===key)return false;
  begin();
  ctx.clearRect(0,0,tw,th);
  edges.set(face||[0,0,1,0,1,1,0,1],layer*8);
  if(bitmap){
   ctx.drawImage(bitmap,0,0,tw,th);
  }else{
   const gradient=ctx.createLinearGradient(0,0,tw,th);
   gradient.addColorStop(0,'#614f99');gradient.addColorStop(.63,'#181535');gradient.addColorStop(1,'#156e78');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,tw,th);ctx.strokeStyle='#baf7ff';ctx.lineWidth=4;
   ctx.strokeRect(16,16,tw-32,th-32);ctx.font='bold '+tw*.44+'px serif';ctx.fillStyle='#cecfff';ctx.textAlign='center';ctx.fillText('V',tw/2,th*.62);
  }
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,tw,th,1,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
  textures.set(layer,key);
  return true;
 }
 function resize(w,h){
  if(W===w&&H===h&&target)return;
  if(target)clearTarget();
  W=w;H=h;
  target=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  function attach(type,format){
   const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
   gl.renderbufferStorage(gl.RENDERBUFFER,format,w,h);
   gl.framebufferRenderbuffer(gl.FRAMEBUFFER,type,gl.RENDERBUFFER,rb);return rb;
  }
  depth=attach(gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT16);colour=attach(gl.COLOR_ATTACHMENT0,gl.RGBA8);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Unsupported opening buffer');
 }
 function draw({lanes,progress,width,height,display,low}){
  if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
  resize(width,height);
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.viewport(0,0,width,height);gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
  gl.uniform4fv(corners,edges);
  gl.uniform1i(sampler,4);gl.uniform1i(detail,rich&&!low);
  assembly.build(lanes,progress,width/height,display);
  gl.uniform1i(film,0);boxes(assembly.boxes,assembly.nb);
  gl.uniform1i(film,1);sheets(assembly.sheets,assembly.ns);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
  gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  return surface.transferToImageBitmap();
 }
 return {draw,upload,release,finish(){begin();gl.generateMipmap(gl.TEXTURE_2D_ARRAY);}};
}
