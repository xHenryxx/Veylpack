// Coordinates are in product space, +Y up, camera on +Z. One unit pool for
// all lanes. Only the used prefix of each buffer is sent to the GPU.
export const stride=24;
export const clamp=x=>Math.max(0,Math.min(1,x));
export function ease(t,a,b){
 const u=clamp((t-a)/(b-a));
 return u*u*(3-2*u);
}
const {sin,cos,PI}=Math;
export class Assembly {
 constructor(){
  this.boxes=new Float32Array(stride*320);
  this.sheets=new Float32Array(stride*40);
  this.stack=Array.from({length:12},()=>new Float32Array(12));
  this.reset();
 }
 reset(){
  this.nb=this.ns=this.depth=0;
  this.stack[0].set([1,0,0,0,1,0,0,0,1,0,0,0]);
 }
 // Nested parent transforms keep hinges and catches attached while turning.
 push(x,y,z,rx=0,ry=0,rz=0){
  const a=this.stack[this.depth++],b=this.stack[this.depth];
  const u=cos(rx),v=sin(rx),c=cos(ry),s=sin(ry),f=cos(rz),g=sin(rz);
  for(let i=0;i<3;i++){
   const h=a[i],j=a[i+3],k=a[i+6],l=h*f+j*g,r=j*f-h*g,d=l*s+k*c;
   b[i]=l*c-k*s;b[i+3]=r*u+d*v;b[i+6]=d*u-r*v;
   b[i+9]=a[i+9]+h*x+j*y+k*z;
  }
 }
 pop(){this.depth--;}
 part(sheet,x,y,z,w,h,d,mat,art=-1,phase=0,side=0,r=.015){
  const a=this.stack[this.depth],b=sheet?this.sheets:this.boxes;
  const n=stride*(sheet?this.ns++:this.nb++);
  b.set(a,n);
  for(let i=0;i<3;i++)b[n+9+i]+=a[i]*x+a[i+3]*y+a[i+6]*z;
  b[n+12]=w;b[n+13]=h;b[n+14]=d;b[n+15]=mat;
  b[n+16]=art;b[n+17]=phase;b[n+18]=side;b[n+19]=r;
  b[n+20]=this.center;b[n+21]=this.sx;b[n+22]=this.sy;b[n+23]=this.time;
 }
 box(x,y,z,w,h,d,mat,art=-1,r=.015){this.part(false,x,y,z,w,h,d,mat,art,0,0,r);}
 foil(lane,t){
  const rip=ease(t,.215,.475),curl=ease(t,.26,.55),open=ease(t,.35,.64);
  const slap=Math.sin(rip*PI);
  const w=1.27,h=2.28;
  // Front and reverse share a torn edge while the cut advances across it.
  for(const sign of [-1,1]){
   this.part(true,0,0,0,w,h,.134,3,lane,rip,sign,open);
   if(t>.545)continue;
   this.push(-w*.5,.92,0,0,0,curl*.26);
   this.push(w*.5-curl*.24,curl*(.24+curl*1.03),curl*.37,curl*.8,0,-curl*.58);
   this.part(true,0,-.92,0,w,h,.134,3,lane,rip,sign*2,slap);
   this.pop();this.pop();
  }
 }
 // The depth and number of edge lines describe the stack. The indexed result
 // browser still exposes each card even for preconstructed decks.
 cards(n,t,base,dy,dz,wide=false){
  const amount=Math.max(1,Math.min(7,n)),f=ease(t,.635,.93);
  const h=wide?1.13:1.55,w=h*813/1185;
  for(let j=0;j<amount;j++){
   const offset=j-(amount-1)*.5;
   const lift=ease(t-j*.014,.405,.825);
   const shift=offset*f*(wide?.131:.108);
   this.push(shift,base+dy*lift+.06*f*(1-Math.abs(offset)/3),dz+.014*j+.36*ease(t,.72,.92),
    -.11*lift,.052*f*offset,-shift*.38);
   this.box(0,0,0,w,h,.013,5,0,.006);
   this.pop();
  }
 }
 hinged(kind,art,w,h,t,metal,insertCount){
  const suitcase=kind==='case',book=kind==='book',gold=metal===2;
  const a=ease(t,.23,.55),lid=suitcase?.14:.089;
  this.box(0,0,-.205,w,h,.21,metal,-1,.052);
  this.box(0,0,-.089,w-.1,h-.1,.036,0,-1,.014);
  for(const side of [-1,1]){
   this.box(side*(w*.5-.036),0,-.025,.07,h-.02,.21,metal);
   this.box(0,side*(h*.5-.034),-.025,w,.068,.21,metal);
   // Hinge knuckles and moving latch hardware.
   if(book)this.box(-w*.5,side*h*.31,.07,.07,h*.32,.085,2);
   else this.box(side*w*.31,h*.5,.07,.26,.066,.074,metal);
   if(suitcase){
    this.push(side*w*.315,-h*.5-.02,-.04,-ease(t,.12,.255)*2.6);
    this.box(0,0,.097,.142,.054,.21,1);
    this.box(0,-.025,.135,.09,.04,.05,0);
    this.pop();
    this.box(side*.26,-h*.5-.08,-.09,.071,.18,.068,1);
    for(const s of [-1,1])this.box(side*(w*.5-.11),s*(h*.5-.07),.077,.16,.069,.04,1);
   }
  }
  if(suitcase)this.box(0,-h*.5-.164,-.09,.58,.087,.087,0);
  const hinge=book?-w*.5:0,top=book?0:h*.5;
  this.push(hinge,top,.075,book?0:-a*2.15,book?-a*2.14:0);
  this.box(-hinge,-top,lid*.5,w,h,lid,metal,art,.038);
  this.box(-hinge,-top,-.012,w-.106,h-.106,.03,suitcase?0:gold?2:7);
  this.pop();
  if(insertCount>1){
   for(let j=-1;j<=1;j++){
    const scale=Math.min((w-.2)*.3,(h-.18)*.68);
    this.box(j*scale*1.03,0,-.02,scale,scale*1.455,.08,5,0);
   }
  }
 }
 carton(art,w,h,t){
  const a=ease(t,.235,.49);
  this.box(0,0,-.135,w,h,.045,0);
  this.box(0,0,.145,w,h,.04,7,art);
  this.push(0,h*.5,-.127,-a*2.54);
  this.box(0,.01,.124,w,.025,.27,7);
  this.box(0,-.071,.24,w*.91,.165,.018,6);
  this.pop();
  for(const sign of [-1,1]){
   this.box(sign*w*.49,0,0,.027,h,.28,7);
   this.push(sign*w*.49,h*.5,0,0,0,-sign*ease(t,.31,.525)*2.41);
   this.box(-sign*w*.16,0,0,w*.32,.018,.266,6);
   this.pop();
  }
 }
 display(art,t,n){
  const w=2.01,h=1.41,a=ease(t,.215,.49),flight=ease(t,.50,.96);
  this.box(0,0,-.11,w,h,.36,7);
  this.box(0,0,.077,w-.05,h-.05,.018,0);
  for(const sign of [-1,1]){
   this.box(0,sign*h*.49,.02,w,.055,.435,7);
   this.box(sign*w*.49,0,.02,.055,h,.435,7);
   this.box(0,sign*h*.49,.237,w,.031,.018,2);
  }
  this.push(0,h*.5,.255,-a*2.28);
  this.box(0,-h*.5,0,w,h,.06,7);
  for(const sign of [-1,1]){
   this.box(sign*w*.48,-h*.5,.035,.038,h*.97,.013,2);
   this.box(0,-h*.5+sign*h*.478,.035,w*.97,.031,.013,2);
   this.box(sign*w*.39,-h*.5,.04,.48,h*.91,.015,7,art);
  }
  this.box(0,-h*.5,.045,.882,h*.97,.029,2);
  this.box(0,-h*.5,.065,.818,h*.94,.016,7,art);
  this.pop();
  const columns=Math.min(3,n),rows=Math.ceil(n/columns);
  for(let k=0;k<n;k++){
   const c=k%columns,r=Math.floor(k/columns);
   const pop=ease(t,.34+r*.018,.78+r*.015);
   this.push((c-(columns-1)*.5)*.615*(1+flight*.4),
    (r-rows*.5)*.028+flight*1.4,.09+r*.009+pop*.76,-pop*.25,0,-(c-1)*flight*.16);
   this.box(0,0,0,.597,1.08,.012,3,art,.005);
   this.pop();
  }
 }
 build(lanes,t,ratio,display){
  this.reset();
  const count=lanes.length;
  for(let i=0;i<count;i++){
   const lane=lanes[i],kind=display?'display':lane.kind;
   const p=clamp(t*(1+.045*(count-1))-i*.045);
   const wide=['case','tin','collection','relic','display','book'].includes(kind);
   const unit=Math.min(wide?.572:.666,ratio/count/(wide?1.6:1.01));
   this.center=(i+.5)*2/count-1;this.sx=unit/ratio;this.sy=unit;this.time=p;
   const enter=ease(p,0,.225),turn=ease(p,0,.48),tilt=ease(p,.145,.45);
   const out=ease(p,.47,.86),rest=ease(p,.64,.92);
   const flick=sin(ease(p,.20,.46)*PI);
   const slide=wide?3.85:3.58;
   const y=-.13*(1-enter)-out*slide-(wide?.27*tilt*(1-out):0);
   const x=(1-turn)*.36-.18*out;
   const pitch=(wide?-.18-.47*tilt:.07)* (1-rest)-.1*flick;
   // A negative X rotation puts the near lip below the far edge.
   const yaw=-.92*(1-enter)+.22-.26*turn+.062*flick;
   const roll=-.16*(1-enter)+.08*(1-turn)-.063*flick-.13*out;
   this.push(x,y,-1.6*(1-enter),pitch,yaw,roll);
   const art=i+1,metal=lane.gold?2:1;
   if(kind==='booster')this.foil(art,p);
   else if(kind==='deck')this.carton(art,1.325,2,p);
   else if(kind==='display')this.display(art,p,Math.min(24,display||lane.inserts||1));
   else if(kind==='digital'||kind==='envelope'){
    const a=ease(p,.25,.585),tech=kind==='digital';
    this.box(0,0,-.12,1.27,2.09,.025,tech?4:7);
    for(const sign of [-1,1]){
     this.push(sign*(.316+a*(tech?1.78:.78)),a*a*(tech?.52:-.91),.113,0,sign*-a*1.92,sign*a*.32);
     this.part(false,0,0,0,.635,2.09,.041,tech?4:7,art,0,sign,.015);
     this.box(sign*.312,0,.023,.011,2.075,.013,tech?4:2);
     this.pop();
    }
   }else if(kind==='collection'||kind==='relic'){
    const a=ease(p,.2,.55),drawer=kind==='collection';
    this.box(0,0,-.148,2.1,1.56,.31,drawer?7:0,-1,.042);
    this.box(0,0,.01,2.02,1.49,.018,2);
    this.box(0,0,.023,1.96,1.43,.019,0);
    const n=Math.min(3,lane.inserts||1);
    for(let j=0;j<n;j++)this.box((j-(n-1)*.5)*.63,0,.09,.586,.86,.091,5,0);
    this.push(drawer?-a*2.7:0,drawer?0:a*a*2.4,.214+a*(drawer?.18:1.04),a*.11,-.29*a,a*.075);
    this.box(0,0,0,2.14,1.598,.14,2,-1,.042);
    this.box(0,0,.079,2.067,1.535,.06,0,art);
    this.pop();
   }else this.hinged(kind,art,kind==='book'?1.29:2.24,kind==='book'?1.92:kind==='case'?1.64:1.32,p,kind==='book'?7:metal,lane.inserts);
   this.pop();
   if(kind!=='display'){
    // Start behind the front panel. Lift clear before fanning across the table.
    const delta=wide?.2:0,z=wide?-.031:-.045;
    this.push(x*(1-rest),-.13*(1-enter)-(wide?.27*tilt*(1-out):0),-1.6*(1-enter)+delta*ease(p,.42,.71),pitch,yaw*(1-rest),roll*(1-rest));
    this.cards(lane.cards,p,0,.76*ease(p,.34,.565)*(1-rest),z,wide);
    this.pop();
   }
   if(this.depth)throw Error('Unbalanced opening assembly');
  }
  return this;
 }
}
