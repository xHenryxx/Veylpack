#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray prints;
uniform vec4 corners[10];
uniform bool film;
uniform bool rich;
in vec3 world,normal;
in vec2 uv;
flat in vec4 paint;
flat in float time;
out vec4 colour;
float pow2(float x){return x*x;}
float hash(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
void main(){
 int m=int(paint.x+.5);
 bool card=m==5, foil=m==3, metal=m==1||m==2, crystal=m==4;
 vec3 base=m==0?vec3(.073,.073,.105):m==1?vec3(.57,.61,.695):m==2?vec3(.77,.54,.236):
         foil?vec3(.62,.66,.764):crystal?vec3(.16,.88,.99):m==6?vec3(.814,.789,.705):card?vec3(.77,.685,.513):vec3(.155,.14,.245);
 vec3 N=normalize(normal),V=normalize(vec3(0.,0.,6.6)-world);
 vec3 dpdx=dFdx(world),dpdy=dFdy(world);
 // Map a photographed front panel by its four corners, never the white photo border.
 int layer=int(max(0.,paint.y));
 vec4 a=corners[2*layer],b=corners[2*layer+1];
 vec2 st=mix(mix(a.xy,a.zw,uv.x),mix(b.zw,b.xy,uv.x),uv.y);
 vec4 art=texture(prints,vec3(clamp(st,.001,.999),float(layer)));
 bool mapped=paint.y>=0.;
 if(film){
  N=normalize(cross(dpdx,dpdy));if(N.z<0.)N=-N;
  float edge=pow(abs(uv.x*2.-1.),3.);
  float hem=1.-smoothstep(.038,.046,min(uv.y,1.-uv.y));
  float wrinkles=sin(uv.x*141.+sin(uv.y*18.)*2.)*cos(uv.y*37.);
  float stripe=sin(uv.x*609.);
  float rip=1.-smoothstep(.0,.022,abs(uv.y-.107));
  float dist=length(vec2((uv.x-.5)*.8,uv.y-.25));
  N.xy+=vec2(.055*wrinkles+.24*stripe*hem,.03*sin(88.*uv.y-uv.x*19.)+
    .075*edge*sin(dist*238.)+.24*hem*sin(uv.y*456.))*(.36+edge+hem+rip*paint.w);
  N=normalize(N);
  if(paint.z<0.)base*=.36;
  if(paint.z>0.&&!gl_FrontFacing)mapped=false;
  if(paint.z<0.)mapped=false;
 }else if(dot(N,V)<0.)N=-N;
 if(mapped)base=mix(base,art.rgb,art.a);
 float noise=rich?hash(floor(uv*vec2(890.,1230.)))-.5:0.;
 if(metal)base+=vec3(.019*(hash(vec2(floor(uv.y*990.),.2))-.5));
 float spec=foil?.87:metal?.67:crystal?.59:card?.18:.24;
 if(!mapped&&metal)spec=.98;
 float t=time*5.7;
 vec3 R=reflect(-V,N);
 float gloss=dot(N,V);
 float rim=pow2(1.-clamp(gloss,0.,1.));
 vec3 key=normalize(vec3(-.72,.84,1.58));
 float diff=.63+.42*max(0.,dot(N,key))+.09*max(0.,dot(N,vec3(.71,.61,.28)));
 // Long studio softboxes, a narrow overhead strip and a second cooler bounce.
 float streak=R.x+.47*R.y+.16*sin(t)-.05;
 float flash=exp(-pow2((streak-.22)*12.))*.44+exp(-pow2((streak+.7)*3.7))*.39;
 flash+=.26*exp(-pow2((R.y-.68)*13.)) +.093*exp(-pow2((streak-.24)*3.));
 vec3 interference=.5+.5*cos(vec3(.4,2.38,4.52)+streak*9.+uv.y*8.+t);
 vec3 reflectance=mix(vec3(.90,.95,1.),interference,crystal?.78:foil?.21:.045);
 if(m==2)reflectance*=vec3(1.,.839,.51);
 vec3 rgb=base*diff+reflectance*spec*flash+rim*spec*vec3(.36,.6,.87);
 if(rich)rgb+=noise*(foil?.031:.013);
 if(film){
  float side=min(uv.x,1.-uv.x);
  float edge=min(uv.y,1.-uv.y);
  rgb*=.86+.14*smoothstep(.0,.06,side);
  rgb+=.31*(1.-smoothstep(0.,.004,side))+.1*(1.-smoothstep(0.,.036,edge));
  float hot=exp(-pow2((uv.x-(paint.w*1.24-.13))*19.)-pow2((uv.y-.105)*96.));
  rgb+=vec3(.86,.95,1.)*hot;
 }
 if(crystal){
  rgb+=.15*interference*pow2(sin((uv.y+uv.x*.5)*22.-t));
  rgb+=vec3(.3,.72,.89)*(1.-smoothstep(.0,.026,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))));
 }
 colour=vec4(rgb,1.);
}
