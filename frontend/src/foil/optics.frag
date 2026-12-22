#version 300 es
precision highp float;
uniform int variant,coating;
uniform float offsetU;
uniform sampler2D face, field, titleInk;
uniform highp sampler2DArray stamp;
uniform vec2 tile;
uniform vec4 layoutInfo, profile, response;
uniform vec2 tilt, resolution;
out vec4 frag;
const vec2 size=vec2(813.,1185.);
float sat(float v){return clamp(v,0.,1.);}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float noise(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float rect(vec2 p,vec4 b){return min(min(p.x-b.x,b.z-p.x),min(p.y-b.y,b.w-p.y));}
vec3 spectrum(float t){return .51+.49*cos(6.283185*(t+vec3(0.,-.33333,-.66667)));}
float shine(float x,float width){return exp(-x*x/width);}
float heightAt(vec2 uv){return texture(field,uv).a;}
void basePrint(){
 vec2 uv=vec2(gl_FragCoord.x/resolution.x,1.-gl_FragCoord.y/resolution.y);
 vec2 p=uv*size;
 vec3 c=texture(face,uv).rgb;
 float l=lum(c);
 bool pend=layoutInfo.x>.5,link=layoutInfo.y>.5;
 float rank=layoutInfo.z;
 float title=profile.x,pattern=profile.y;
 bool millennium=variant==5||variant==6, pharaoh=variant==3||variant==4;
 bool gilded=variant>=6&&variant<=10, premium=variant==8;
 bool ghost=response.w>.5;
 float angle=tilt.x*.36+tilt.y*.91;
 float azimuth=tilt.x*.87-tilt.y*.43;
 float beam=(uv.x-.52)*.68+(uv.y-.36)*.98-angle*.8;
 float phase=.48-(uv.y-.32)*1.13+(uv.x-.5)*(.24+.42*azimuth)+angle*.67;
 float highlight=shine(beam,.054);
 vec3 spectral=spectrum(phase);
 float lod=smoothstep(115.,470.,resolution.x);
 // The type and its surrounding sheet are separate reflective surfaces.
 bool sheet=profile.w>.5&&!gilded&&!ghost;
 vec4 lettering=vec4(0.);
 if(title!=0.&&rect(p,vec4(54.,59.,674.,129.))>=0.){
  vec2 q=(p-vec2(54.,59.))/vec2(620.,70.);
  float level=max(0.,log2(size.x/resolution.x));
  float mask=textureLod(titleInk,q,level).r;
  if(mask<=0.&&!sheet)return;
  float glint=shine(sin((uv.x*.88-azimuth*.53-angle)*4.1+uv.y*5.),.17);
  float polish=.46+.24*cos((uv.y-.073)*82.+angle*5.)+.42*glint;
  bool gold=title==2.||title==4.;
  vec3 metal=gold?mix(vec3(.39,.19,.04),vec3(1.,.84,.30),sat(polish*1.36)):
                    mix(vec3(.21,.23,.26),vec3(.93,.97,1.),sat(polish*1.22));
  if(title>=3.)metal=mix(metal,spectrum(phase+uv.x*.79+noise(floor(p/3.))*.19),gold?.20:.31);
  if(title==5.)metal=mix(vec3(.47,.018,.024),vec3(1.,.34,.04),glint)+noise(floor(p/2.))*.12;
  if(title>=6.){
   vec3 tint[6]=vec3[6](vec3(.82,.049,.036),vec3(.06,.27,.87),vec3(.03,.61,.32),
      vec3(.54,.13,.77),vec3(.79,.36,.15),vec3(.27,.48,.67));
   metal=tint[int(title)-6]*(.54+polish*.87)+.12*glint;
  }
  if(premium){
   vec2 stepUV=vec2(1.,-1.)/vec2(620.,70.);
   float ridge=textureLod(titleInk,q+stepUV,level).r-textureLod(titleInk,q-stepUV,level).r;
   metal+=vec3(.8,.62,.32)*clamp(ridge,-.52,.67);
  }
  if(pattern==3.)metal*=.85+.22*sin(p.y*.54+angle*6.);
  lettering=vec4(metal+.29*glint,mask);
  if(!sheet){frag=lettering;return;}
 }
 if(response.x==0.)return;
 float artEdge=rect(p,pend?vec4(54.,211.,759.,735.):vec4(94.,216.,717.,836.));
 float outer=min(min(p.x,813.-p.x),min(p.y,1185.-p.y));
 float effect=rect(p,vec4(56.,892.,757.,1115.));
 bool art=artEdge>0.;
 bool rim=outer<25.;
 bool frame=(artEdge<=0.&&artEdge>=-12.)||(effect<0.&&effect>=-9.);
 bool symbol=length(p-vec2(717.,90.))<37.;
 if(rank!=0.&&abs(p.y-168.)<24.){
  float dx=(rank<0.?p.x:813.-p.x)-(abs(rank)>11.?88.:106.);
  float stepX=abs(rank)>11.?57.:53.;
  float j=round(dx/stepX);
  symbol=symbol||(j>=0.&&j<abs(rank)&&length(vec2(dx-j*stepX,p.y-168.))<23.);
 }
 // Link arrows participate in the same reflecting surface.
 if(link&&artEdge>=-31.)art=true;
 bool goldParts=gilded&&(frame||rim||symbol||abs(p.y-134.)<2.&&abs(p.x-405.)<342.);
 if(pend&&rect(p,vec4(116.,745.,697.,875.))>=0.)return;
 if(effect>=0.){
  if((variant!=1&&variant!=2)||l<.55)return;
  vec2 extent=variant==1?vec2(154.,161.):vec2(390.,119.);
  vec2 q=(p-vec2(405.,1000.))/extent+.5;
  if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))return;
  vec2 scale=size*1024./(resolution*extent);
  vec4 emblem=textureLod(stamp,vec3(q*tile.x+tile.y,float(variant-1)),log2(max(scale.x,scale.y)));
  if(emblem.a<=0.)return;
  vec3 ink=variant==2?vec3(.86,.82,.76)*sat(emblem.r/emblem.a):mix(vec3(.51,.32,.12),spectral,.44);
  frag=vec4(ink,emblem.a*sat(.16+.42*shine(beam,.19)+.17*sin(angle*5.)));return;
 }
 if(!art&&!symbol&&!goldParts&&!sheet)return;
 if(!art&&ghost&&!goldParts)return;
 // Surface details come from artwork only. Keep the finite-difference
 // stencil out of the adjacent frame, symbols, and printed rules.
 float interior=smoothstep(0.,10.,artEdge);
 vec4 m=mix(vec4(.5,0.,.5,.5),texture(field,uv),interior);
 vec2 d=1./vec2(textureSize(field,0));
 vec2 slopes=interior*vec2(heightAt(uv+vec2(d.x,0))-heightAt(uv-vec2(d.x,0)),
                  heightAt(uv+vec2(0,d.y))-heightAt(uv-vec2(0,d.y)));
 vec3 halfVector=normalize(vec3(tilt*.72+vec2(.34,-.29)-(uv-.5)*.85,1.));
 vec3 normal=normalize(vec3(-slopes*4.,1.));
 float facing=max(0.,dot(normal,halfVector));
 float metal=art?m.r:symbol?.86:rim?.94:frame?.78:.38;
 float rough=clamp(.76-.48*metal+.19*m.g,.14,.95);
 float spec=pow(facing,mix(65.,6.,rough));
 if(ghost&&!goldParts){
  vec2 drift=tilt*(m.b-.48)*vec2(.008,.0055)*smoothstep(0.,20.,artEdge);
  vec3 shifted=texture(face,uv+drift).rgb;
  float veil=shine(angle+.52+(uv.x-.5)*.34,.056);
  float reveal=smoothstep(-.54,.22,angle+.36+.38*(m.b-.5)+.28*(uv.y-.4));
  vec3 pearl=mix(vec3(.80,.87,.94),spectrum(phase*.47+.39),.16+.19*(1.-m.b));
  float contrast=(.12+.94*reveal)*(.47+.84*m.b)*(1.-.86*veil);
  vec3 relief=pearl+(lum(shifted)-.58)*contrast+shifted*.035;
  relief+=dot(slopes,halfVector.xy)*1.35*contrast+.14*spec-.22*m.g*contrast;
  frag=vec4(mix(relief,vec3(.97,.98,1.),veil*.85),1.);return;
 }
 float power=response.x*(.27+.73*metal)*(.38+.55*highlight+.23*spec);
 vec3 result=c;
 float reliefMask=0.;
 if(premium&&art){
  vec2 depthGrad=vec2(texture(field,uv+d*3.).b-texture(field,uv-d*3.).b,
    texture(field,uv+d*vec2(3.,-3.)).b-texture(field,uv-d*vec2(3.,-3.)).b);
  reliefMask=smoothstep(9.,15.,artEdge)*smoothstep(.12,.36,length(depthGrad)+.14*m.b)*smoothstep(.18,.67,m.g);
 }
 if(goldParts||reliefMask>.01){
  float ridge=goldParts?min(abs(artEdge+6.),min(abs(effect+4.),abs(outer-12.))):m.a*7.;
  if(symbol)ridge=0.;
  float reflection=.48+.31*sin(beam*12.+(premium?ridge*.44:0.))+.25*spec+.32*highlight;
  vec3 gold=mix(vec3(.29,.145,.042),vec3(1.,.78,.28),sat(reflection));
  gold=mix(gold,vec3(1.,.965,.74),smoothstep(.78,1.3,reflection));
  if(premium)gold+=dot(slopes,halfVector.xy)*1.5+.09*cos(ridge*.64);
  if(variant==10){
   float facet=shine(sin((p.x+p.y)*.57),.22)*noise(floor(p/4.));
   gold+=facet*(spectral*.39+.27)*(.5+highlight);
  }
  frag=vec4(mix(c,gold,goldParts?(symbol?smoothstep(.22,.74,l)*.67:.95):reliefMask),1.);return;
 }
 if(pattern==0.){
  // Continuous grating. No granulation on Super or Ultra.
  vec3 film=spectral*(.57+.65*l)+c*.49;
  result=mix(c,film,sat(power*.94))+.105*power*spec;
 }else{
  vec2 grid=p;
  if(pattern==1.)grid=vec2(p.x+p.y,p.y-p.x)*.7071;
  float pitch=pattern==4.?5.5:pattern==1.?5.1:3.5;
  vec2 period=pattern==1.?vec2(pitch*.87,pitch*1.72):vec2(pitch);
  vec2 cell=floor(grid/period),f=fract(grid/period)-.5;
  float grain=noise(cell);
  float sparkle=shine(sin(grain*11.+phase*5.+beam*2.),.15);
  float facet=1.-smoothstep(.075,.38,abs(f.x));
  if(pattern==4.)facet=max(facet,1.-smoothstep(.075,.38,abs(f.y)));
  else facet*=1.-smoothstep(.26,.5,abs(f.y));
  // Integrate subpixel cells on thumbnails instead of letting them alias.
  float flashes=mix(.22,facet*(.15+1.4*sparkle),lod);
  vec3 prism=spectrum(phase+(grain-.5)*(.04+.17*lod)+.05*sin(beam*22.));
  vec3 silver=vec3(.90,.95,1.);
  vec3 foil=mix(prism,silver,response.z);
  if(pattern==1.||pattern==4.){
   if(frame&&effect<0.&&effect>-9.)foil=mix(foil,vec3(1.,.54,.21),.55);
   float band=shine(sin(beam*8.2+phase*2.),.24);
   float amount=power*(.29+.36*band+flashes*1.28);
   if(!art&&!rim&&!frame)amount*=symbol?.6:.71;
   if(pattern==1.)amount*=.82+.53*shine(sin((p.x+p.y)*.019+angle*5.),.21);
   result=mix(c,foil,sat(amount*.68))+foil*amount*.32;
   result*=1.-lod*power*(1.-facet)*.26;
   if(pattern==4.)result+=prism*flashes*(art?.18:.07)*(.3+highlight);
  }else if(pattern==2.){
   float curve=p.y*.45+sin(p.x*.031)*2.5+11.*m.a+4.*m.b;
   float cut=pow(.5+.5*cos(curve+angle*3.),5.)*(.25+.75*m.g);
   if(rim)cut=step(.51,fract((p.x+p.y)/17.)+fract((p.x-p.y)/17.)*.45);
   float dust=shine(dot(f,f),.005)*sparkle;
   result=mix(c,foil,power*(.19+.57*cut*lod))+
      power*(prism*(dust*2.7*lod+m.g*.24)+spec*.29)+dot(slopes,halfVector.xy)*response.y;
  }else{
   vec3 alloy=mix(vec3(.52,.63,.77),vec3(1.,.76,.46),.5+.5*sin(beam*6.+m.b*3.));
   float chisel=dot(slopes,halfVector.xy)*response.y*(1.55+1.23*m.b);
   float gleam=pow(facing,22.)*(.41+.64*m.g);
   float satin=(grain-.5)*lod*(.11+.18*(1.-m.b));
   result=mix(c,alloy,.11+.24*power)+chisel+alloy*(gleam*.61+highlight*.12+satin)-m.g*.15;
   if(rim)result=mix(result,silver,.24+.26*spec);
  }
 }
 if(premium)result=mix(result,vec3(1.,.85,.56),.12*highlight+.045*spec);
 if(pharaoh&&art){
  vec2 q=(p-vec2(94.,216.))/623.;
  q.x=fract(q.x+offsetU);
  float mask=texture(stamp,vec3(clamp(q,.001,.999)*tile.x+tile.y,2.)).a;
  float visibility=.13+.63*highlight+.21*shine(sin(uv.y*8.+angle*4.),.2);
  result+=vec3(.14,.13,.1)*(noise(floor(p/1.7))-.5)*visibility;
  result=mix(result,spectrum(phase+.16*uv.x)+.17,mask*visibility*.83);
 }
 result=mix(result,lettering.rgb,lettering.a);
 frag=vec4(clamp(result,0.,1.),1.);
}

// Surface film coordinates stay fixed on the sheet as the illumination moves.
void main(){
 frag=vec4(0.);
 basePrint();
 bool hieroglyphs=variant==5||variant==6||coating==9;
 if(!hieroglyphs&&coating==0)return;
 vec2 uv=vec2(gl_FragCoord.x/resolution.x,1.-gl_FragCoord.y/resolution.y);
 vec2 p=uv*size;

 vec3 paper=texture(face,uv).rgb;
 vec3 base=mix(paper,frag.rgb,frag.a);
 float light=dot(tilt,vec2(.73,.65));
 float beam=dot(uv-vec2(.5,.4),vec2(.7,1.))-.74*light;
 float phase=uv.x*.62-uv.y*1.14+dot(tilt,vec2(-.46,.92));
 float focus=shine(beam,.061);
 float text=rect(p,vec4(56.,892.,757.,1115.));
 bool pend=layoutInfo.x>.5;
 float art=rect(p,pend?vec4(54.,211.,759.,735.):vec4(94.,216.,717.,836.));
 float amount=.0,cell=.0;
 vec3 alloy=vec3(0.);
 vec2 q;
 if(hieroglyphs){
  // Apply after type, gold relief and symbol shading. No early returns in
  // basePrint can punch a hole through the final laminated pattern.
  vec2 pos=vec2(fract(uv.x+offsetU),uv.y);
  float glyph=texture(stamp,vec3(pos*tile.x+tile.y,3.)).a;
  float dust=noise(floor(p/1.7))-.5;
  float strength=.18+.49*focus+.20*shine(sin(uv.y*8.+light*4.),.2);
  bool rules=text>=0.||(pend&&rect(p,vec4(116.,745.,697.,875.))>=0.);
  strength*=rules?.21+.19*smoothstep(.22,.62,lum(paper)):.86;
  base+=vec3(.14,.13,.10)*dust*strength;
  frag=vec4(mix(base,spectrum(phase+.16*uv.x)+.17,glyph*strength),1.);
  return;
 }
 if(coating==1){
  q=p/vec2(13.,13.);
  vec2 line=abs(fract(q)-.5);
  amount=.065+.24*(1.-smoothstep(.01,.12,min(line.x,line.y)));
  cell=noise(floor(q))*.15;
 }else if(coating==2){
  q=p/21.;q.x+=.5*mod(floor(q.y),2.);
  amount=.036+.38*(1.-smoothstep(.24,.34,length(fract(q)-.5)));
  cell=noise(floor(q))*.34;
 }else if(coating==3){
  q=p/42.;q.x+=.5*mod(floor(q.y),2.);
  vec2 z=fract(q)-.5;
  float a=atan(z.x,z.y)*5.;
  float r=.245+.109*cos(a);
  amount=.045+.49*(1.-smoothstep(r-.028,r+.026,length(z)));
  cell=noise(floor(q))*.46;
 }else if(coating==4||coating==10){
  if(coating==10&&art>0.)return;
  q=vec2(p.x+p.y*.47,p.y)/34.;
  vec2 f=fract(q);
  cell=noise(floor(q)+step(1.,f.x+f.y)*vec2(.61,.13));
  amount=.11+.39*shine(sin(cell*6.28+light*4.),.13);
 }else if(coating==5){
  q=p/22.;cell=noise(floor(q));
  amount=.07+.38*shine(sin(6.28*cell+light*3.),.19)*step(.055,min(fract(q.x),fract(q.y)));
 }else if(coating==6){
  if(text>=0.||length(p-vec2(717.,90.))<39.)return;
  base=mix(base,vec3(lum(base))+.055,.40);
  amount=.21+.21*focus;
 }else if(coating==7){
  q=p/74.;
  vec2 t=abs(fract(q)-.5);
  float traces=min(abs(t.x-.43),abs(t.y-.43));
  amount=.052+.41*(1.-smoothstep(.008,.024,traces));
  vec2 z=fract(q)-.5;
  float k=min(abs(z.x+.29),abs(abs(z.y)-.8*(z.x+.27)));
  float cc=abs(length(z-vec2(.18,0.))-.16);
  if(abs(z.y)<.2&&((z.x<-.04&&k<.026)||(cc<.026&&(z.x<.22||abs(z.y)>.09))))amount+=.38;
  cell=noise(floor(q))*.24;
 }else{
  if(coating==8&&(art>=0.||text>=0.||min(min(p.x,813.-p.x),min(p.y,1185.-p.y))>54.))return;
  q=coating==9?uv:fract(uv*vec2(1.7,1.));
  amount=.04+.62*texture(stamp,vec3(q*tile.x+tile.y,coating==9?3.:2.)).a;
 }
 alloy=spectrum(phase+cell*.67);
 if(coating==6)alloy=mix(vec3(.82,.86,.92),alloy,.21);
 float visibility=(.27+.79*focus)*(.5+.5*lum(paper));
 if(text>=0.||(pend&&p.y>735.&&p.y<870.))visibility*=.42*smoothstep(.22,.62,lum(paper));
 frag=vec4(mix(base,alloy+.18,sat(amount*visibility)),1.);
}
