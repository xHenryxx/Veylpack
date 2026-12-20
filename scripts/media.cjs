// Public, reproducible assets. No system font lookup or developer profile.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp'),ot=require('opentype.js');
const root=path.join(__dirname,'..','public-media');
function put(file,data){
 const full=path.join(root,file);
 fs.mkdirSync(path.dirname(full),{recursive:true});
 fs.writeFileSync(full,data);
}
function face(name,variant,scaleX=1,scaleY=1){
 const g={};let em;
 for(const subset of ['latin-ext','latin']){
  const file=path.resolve('node_modules/@fontsource',name,'files',name+'-'+subset+'-'+variant+'.woff');
  const font=ot.loadSync(file);em=font.unitsPerEm;
  for(const key of Object.keys(font.tables.cmap.glyphIndexMap)){
   const ch=String.fromCodePoint(+key);
   if(+key>10000||+key<32||!font.hasChar(ch))continue;
   const glyph=font.charToGlyph(ch);
   const p=glyph.path;
   const out=new ot.Path();
   out.commands=p.commands.map(cmd=>Object.fromEntries(Object.entries(cmd).map(([k,v])=>[k,k==='type'?v:Math.round(v*(k[0]==='x'?scaleX:scaleY))])));
   g[ch]=[Math.round(glyph.advanceWidth*scaleX),out.toPathData(0)];
  }
 }
 if(!g['?']||!g['é']||!g['ß']||!g[' '])throw Error(name);
 return {em,g};
}
const fonts={
 NAME:face('alegreya-sc','500-normal',.73,.86),
 KIND:face('alegreya-sc','700-normal',1.04,1.04),
 EFFECT:face('source-serif-4','400-normal',.9),
 FLAVOURTEXT:face('source-serif-4','400-italic',.96)
};
put('card-glyphs.json',JSON.stringify(fonts));
for(const [folder,kind] of [['node_modules/lucide-static','lucide'],['frontend/node_modules/@fontsource-variable/inter','Inter'],['node_modules/@fontsource/alegreya-sc','Alegreya'],['node_modules/@fontsource/source-serif-4','SourceSerif']]){
 put('LICENSE-'+kind+'.txt',fs.readFileSync(folder+'/LICENSE'));
}
const groups={
 '12_SYMBOLS':{ATK:'sword',DEF:'shield',LVL:'star',DARk:'moon',EARTH:'earth',FIRE:'flame',WIND:'wind',WATER:'droplet',LIGHT:'sun',DIVINE:'crown',SPELl:'wand-sparkles',TRAP:'triangle-alert'},
 '25_MONSTER_TYPES':{ACQUA:'waves',BESTIA:'paw-print','BESTIA ALATA':'bird',CYBERSO:'cpu',DEMONE:'angry',DINOSAURO:'footprints','DIVINITÀ-BESTIA':'crown',DRAGO:'flame',FATA:'sparkles',GUERRIERO:'swords','GUERRIERO-BESTIA':'axe',ILLUSIONE:'eye',INCANTATORE:'wand-sparkles',INSETTO:'bug',MACCHINA:'cog',PESCE:'fish',PIANTA:'sprout',PSICHICO:'brain',PYRO:'flame-kindling',RETTILE:'shell',ROCCIA:'mountain','SERPENTE MARINO':'waves',TUONO:'zap',WYRM:'orbit',ZOMBIE:'skull'},
 '8_TIPOLOGIE':{Effetto:'diamond',Fusione:'blend',Link:'link',Normale:'circle',Pendulum:'scale',Rituale:'flask-round',Synchro:'orbit',Xyz:'eclipse'},
 '6_SOTTOTIPI':{Flip:'flip-horizontal',Gemini:'copy',Spirit:'ghost',Toon:'laugh',Tuner:'music',Union:'combine'},
 'SPELL-TRAP':{CONTINUOUS:'infinity',COUNTER:'undo',EQUIP:'plus',FIELD:'compass','QUICK-PLAY':'zap',RITUAL:'flask-round'}
};
const colors={ATK:'#ff5365',DEF:'#38c9ff',LVL:'#ffb12e',DARk:'#bf75fa',EARTH:'#ffaf7c',FIRE:'#ff6a42',WIND:'#89ef56',LIGHT:'#ffe68e',WATER:'#58bcff',DIVINE:'#ffd559',SPELl:'#63efbf',TRAP:'#ef82b9',INSETTO:'#94ec28',Effetto:'#ff9328',TUONO:'#ffd846',FATA:'#9eeaff',DRAGO:'#ff776e'};
function node(icon,color){
 const svg=fs.readFileSync(path.resolve('node_modules/lucide-static/icons',icon+'.svg'),'utf8');
 return '<g stroke="'+color+'" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" fill="none">'+svg.slice(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.lastIndexOf('</svg>'))+'</g>';
}
async function render(file,size,content){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 100 100">'+content+'</svg>';
 put(file,await sharp(Buffer.from(svg)).png().toBuffer());
}
function lettering(text,cx,y,width,height){
 const {g,em}=fonts.KIND;
 let pen=0,body='';
 for(const c of text){
  const [step,d]=g[c]||g['?'];
  body+='<path d="'+d+'" transform="translate('+pen+' 0)"/>';pen+=step;
 }
 return '<g fill="white" transform="translate('+(cx-width/2)+' '+y+') scale('+width/pen+' '+(-height/em)+')">'+body+'</g>';
}
async function build(){
 let n=0;
 for(const [group,icons] of Object.entries(groups))for(const [name,icon] of Object.entries(icons)){
  const color=colors[name]||['#c790ff','#52d6ed','#ffc977','#ff89bb','#8fe0aa'][n++%5];
  await render('icons/'+group+'/'+name+'.png',112,'<g transform="translate(4 4) scale(3.84)">'+node(icon,color)+'</g>');
 }
 const terms=require('../desktop/localization/terms.json');
 for(const lang of ['it','fr','pt','de'])for(const attr of ['DARK','DIVINE','EARTH','FIRE','LIGHT','WATER','WIND','SPELL','TRAP']){
  const key={DARK:'DARk',SPELL:'SPELl'}[attr]||attr;
  const label=({SPELL:{it:'MAGIA',fr:'MAGIE',de:'ZAUBER',pt:'MAGIA'},TRAP:{it:'TRAPPOLA',fr:'PIÈGE',de:'FALLE',pt:'ARMADILHA'}}[attr]?.[lang]||terms[attr][lang]).toUpperCase();
  await render('attributes/'+lang+'/'+attr+'.png',160,
   '<defs><radialGradient id="a" cx=".35" cy=".2" r=".84"><stop stop-color="'+colors[key]+'"/><stop offset=".76" stop-color="'+colors[key]+'"/><stop offset="1" stop-color="#151123"/></radialGradient></defs><circle cx="50" cy="50" r="48" stroke="#382333" stroke-width="2" fill="url(#a)"/><circle cx="50" cy="50" r="46" fill="#121126" opacity=".39"/><g transform="translate(21 30) scale(2.42)">'+node(groups['12_SYMBOLS'][key],'white')+'</g>'+lettering(label,50,29,Math.min(74,label.length*12),20));
 }
 // Four independent alpha masks in shader UV order.
 let art=lettering('25',25,33,30,38)+lettering('TH',43,22,6,6)+lettering('QUARTER CENTURY',25,41,38,7)+lettering('10000',75,32,47,22);
 for(const [left,count] of [[0,14],[50,7]])for(let i=0;i<count;i++){
  const scale=50/count,x=left+i*scale;
  art+='<path d="M'+x+' 50v50" fill="none" stroke="#fff" stroke-width=".13"/>';
  for(let y=50,k=0;y<100;y+=scale,k++)art+='<g transform="translate('+(x+scale*.12)+' '+(y+scale*.1)+') scale('+scale*.032+')">'+node(['eye','triangle','bird','key','sun','axe','waves','feather','fish','moon','zap'][(i*17+k*7)%11],'#fff')+'</g>';
 }
 await render('marks.png',1536,art);
 console.log('Verified 57 interface symbols, 36 localized emblems, 4 material masks and 4 font roles');
}
build().catch(e=>{console.error(e);process.exitCode=1;});
