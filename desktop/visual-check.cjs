// Runs in the disposable Windows installer test, after the network is disabled.
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:sleep}=require('node:timers/promises');
module.exports=async function visualCheck(win,run,output){
 const report={};
 const wait=async(expression,label)=>{
  for(let i=0;i<160;i++){if(await run(expression))return;await sleep(100);}
  throw Error('Timeout waiting for '+label);
 };
 const capture=async name=>fs.writeFile(path.join(output,name+'.png'),(await win.webContents.capturePage()).toPNG());
 const session=await run('window.electronAPI.readSession()');
 const catalog=JSON.parse(await fs.readFile(path.join(output,'../ygo-data/cards.json'),'utf8'));
 const prints=[[76922029,'Ultra Rare'],[53129443,'Quarter Century Secret Rare'],[10000,'10000 Secret Rare'],
   [60990740,'Rare'],[41999284,'Secret Rare']];
 const cards=prints.map(([id,rarity])=>{
  const c=(catalog.data||catalog).find(row=>row.id===id);
  return {...c,effect:c.desc,image:'ygo-data://cards/'+id+'.jpg',rarity,uid:'check-'+id,count:1};
 });
 const save=data=>run('window.electronAPI.saveSession('+JSON.stringify(data)+')');
 const close=()=>run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))');
 const selector=id=>'.card-cell[data-card-uid="check-'+id+'"] img';
 const query=sel=>'document.querySelector('+JSON.stringify(sel)+')';
 const open=async sel=>{
  await run(query(sel)+'.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,button:2}))');
  await wait('!!document.querySelector(".rg-front canvas[data-backend]")','inspector '+sel);
 };
 const mouse=(type,x,y,options={})=>win.webContents.sendInputEvent({type,x:Math.round(x),y:Math.round(y),...options});
 const rect=sel=>run(query(sel)+'.getBoundingClientRect().toJSON()');
 try{
  await save({version:1,cards,deck:[],extraDeck:[],manualPool:true});
  await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload();});
  win.focus();
  await wait('!!document.querySelectorAll(".app-tab")[1]','deck tab');
  await run('document.querySelectorAll(".app-tab")[1].click()');
  await wait('document.querySelectorAll(".card-cell").length===5','five control prints');
  await sleep(600);
  for(const [id,expected] of [[10000,'?,?'],[60990740,'0,0']]){
   await run(query(selector(id))+'.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}))');
   await wait('Array.from(document.querySelectorAll(".inspector-combat b"),b=>b.textContent).join(",")==='+JSON.stringify(expected),'ATK and DEF '+expected);
  }
  report.stats=true;
  for(const [id] of prints.slice(0,3)){
   await open(selector(id));await sleep(360);
   const sample=await run('('+sampleAlpha.toString()+')('+id+')');
   report[id]=sample;
   await capture('print-'+id);
   if(!sample.ink||sample.stray)throw Error('Incorrect foil coverage '+id+' '+JSON.stringify(sample));
   if(id===76922029){
    const box=await rect('.rg-turn'),x=box.x+.1*box.width,y=box.y+box.height/2;
    mouse('mouseMove',x,y);
    mouse('mouseDown',x,y,{button:'left',clickCount:1});
    for(let i=1;i<=8;i++){
     mouse('mouseMove',x+box.width*i/8,y,{modifiers:['leftButtonDown']});await sleep(24);
    }
    await wait('new DOMMatrix(getComputedStyle(document.querySelector(".rg-turn")).transform).m33<-.85','card back');
    await capture('reverse');
    mouse('mouseUp',x+box.width,y,{button:'left',clickCount:1});
    await wait('document.querySelector(".rg-turn").style.transform==="none"','front reset');
    report.rotation=true;
   }
   await close();await wait('!document.querySelector(".rg-view")','close viewer');
  }
  assert.equal(await run('document.querySelectorAll(".deck-thumb-wrap").length'),0);
  for(const id of [76922029,41999284]){
   const thumb='.deck-thumb-wrap[data-card-uid="check-'+id+'"]';
   await run(query(selector(id))+'.click()');await wait('!!'+query(thumb),'add card');
   await open(thumb);
   await close();
   await run(query(thumb)+'.click()');await wait('!'+query(thumb),'remove card');
  }
  report.editor=true;
  await run('document.querySelector(".action-settings").click()');
  await wait('!!document.querySelector("button.coffee")','Ko-fi');
  await sleep(450);
  await run('document.querySelector(".coffee").scrollIntoView({block:"center"})');
  const box=await rect('button.coffee');
  const style=()=>run('(()=>{const b=document.querySelector(".coffee"),s=getComputedStyle(b);return [s.filter,s.backgroundImage,s.transitionProperty,s.transform]})()');
  mouse('mouseMove',1,1);await sleep(300);
  const rest=await style();
  for(const offset of [.15,.6,.85]){
   mouse('mouseMove',box.x+box.width*offset,box.y+box.height/2);
   await sleep(100);
   assert.deepEqual(await style(),rest);
  }
  assert.equal(rest[0],'none');assert.equal(rest[2],'background-position');
  await wait('document.querySelector(".coffee").matches(":hover")','Ko-fi pointer');
  report.coffee=true;
  await close();
  return report;
 }finally{
  await sleep(650);
  await save(session);
 }
};

function sampleAlpha(id){
 const src=document.querySelector('.rg-front canvas');
 const {width:w,height:h}=src;
 const ctx=new OffscreenCanvas(w,h).getContext('2d');
 ctx.drawImage(src,0,0);
 const bytes=ctx.getImageData(0,0,w,h).data;
 let ink=0,stray=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x+.5)*813/w,v=(y+.5)*1185/h;
  const a=bytes[4*(y*w+x)+3];
  if(a<2)continue;
  if(id===76922029){
   if(v>64&&v<124&&u>61&&u<410)ink++;
   if(v>64&&v<124&&u>427&&u<666)stray++;
  }else if(v>899&&v<1100&&u>65&&u<748){
   const dx=Math.abs(u-405),dy=Math.abs(v-1000);
   if(id===53129443?(dx>80||dy>84||dx>54&&dy>68):(dx>198||dy>63||dx>178&&dy>44))stray++;
   else ink++;
  }
 }
 return {backend:src.dataset.backend,ink,stray};
}
