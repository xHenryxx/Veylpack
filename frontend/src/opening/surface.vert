#version 300 es
precision highp float;
layout(location=0) in vec3 local;
layout(location=1) in vec3 norm;
layout(location=2) in vec3 ex;
layout(location=3) in vec3 ey;
layout(location=4) in vec3 ez;
layout(location=5) in vec3 origin;
layout(location=6) in vec4 size;
layout(location=7) in vec4 params;
layout(location=8) in vec4 lane;
uniform bool film;
out vec3 world,normal;
out vec2 uv;
flat out vec4 paint;
flat out float time;
float ridge(float x){return sin(39.*x)*.44+cos(81.*x)*.28+sin(103.*x)*.16;}
void main(){
 mat3 frame=mat3(ex,ey,ez);
 vec3 p=local*size.xyz;
 vec3 n=norm;
 uv=vec2(local.x+.5,.5-local.y);
 time=lane.w;
 paint=vec4(size.w,params.x,params.z,params.y);
 if(film){
  float x=uv.x;
  float side=sign(params.z);
  bool torn=abs(params.z)>1.5;
  float freed=smoothstep(x-.13,x+.05,params.y*1.24-.13);
  float boundary=.101+(.013*ridge(x)+.012*x)*(.56+.44*freed);
  uv.y=torn?uv.y*boundary:mix(boundary,1.,uv.y);
  p.y=(.5-uv.y)*size.y;
  float center=1.-pow(abs(2.*x-1.),6.);
  float crimp=smoothstep(.03,.135,min(uv.y,1.-uv.y));
  float edge=smoothstep(.17,.48,abs(x-.5));
  float wave=sin(21.*x+5.*uv.y+time*3.)*.017+sin(45.*x-12.*uv.y)*.009;
  float crack=freed*(1.-smoothstep(.10,.24,uv.y));
  float lift=side*crack*(torn?.12:.079)*center;
  p.z=side*center*(.008+crimp*size.z*.76)+wave*(.31+edge)+lift;
  p.y+=crack*(torn?.034:-.012)+.011*edge*sin(16.*uv.y+time*9.);
  p.x+=.014*sin(uv.y*12.+time*9.)*(edge+.24);
  n=vec3(0.,0.,side);
 }else{
  float radius=min(params.w,.499*min(size.x,min(size.y,size.z)));
  vec3 core=clamp(p,-.5*size.xyz+radius,.5*size.xyz-radius);
  n=normalize(p-core);
  p=core+n*radius;
  if(abs(norm.z)<.99) paint.y=-1.;
  if(norm.z<-.5){uv.x=1.-uv.x;if(size.w!=5.)paint.y=-1.;}
  if(params.z!=0.)uv.x=uv.x*.5+(params.z>0.?.5:0.);
 }
 world=frame*p+origin;
 normal=frame*n;
 float w=1.-world.z/6.6;
 gl_Position=vec4(world.x*lane.y+lane.x*w,world.y*lane.z,-world.z*.133,w);
}
