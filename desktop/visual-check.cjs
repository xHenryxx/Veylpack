// Runs in the disposable Windows installer test, after the network is disabled.
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:sleep}=require('node:timers/promises');
module.exports=async function visualCheck(win,run,output){
 const report={};
 const wait=async(expression,label)=>{
  for(let i=0;i<160;i++){if(await run("Boolean("+expression+")"))return;await sleep(100);}
  throw Error('Timeout waiting for '+label);
 };
 const capture=async name=>fs.writeFile(path.join(output,name+'.png'),(await win.webContents.capturePage()).toPNG());
 const screen=async name=>fs.writeFile(path.join(output,name+'.jpg'),(await win.webContents.capturePage()).toJPEG(92));
 const find=async selector=>{
  await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"f",ctrlKey:true,bubbles:true,cancelable:true}))');
  await wait('document.activeElement==='+query(selector),'Ctrl+F '+selector);
 };
 const session=await run('window.electronAPI.readSession()');
 const catalog=JSON.parse(await fs.readFile(path.join(output,'../ygo-data/cards.json'),'utf8'));
 const prints=[[76922029,'Ultra Rare'],[53129443,'Quarter Century Secret Rare'],[10000,'10000 Secret Rare'],
   [60990740,'Rare'],[41999284,'Secret Rare'],[46986420,'Millennium Rare'],[89631139,'Millennium Gold Rare']];
 const cards=prints.map(([id,rarity])=>{
  const c=(catalog.data||catalog).find(row=>row.id===id);
  assert.ok(c,'Missing control card '+id);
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
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await wait('!!document.querySelectorAll(".app-tab")[1]','deck tab');
  await run('document.querySelectorAll(".app-tab")[1].click()');
  await wait('document.querySelectorAll(".card-cell").length===7','seven control prints');
  await sleep(600);
  for(const [id,expected] of [[10000,'?,?'],[60990740,'0,0']]){
   await run(query(selector(id))+'.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}))');
   await wait('Array.from(document.querySelectorAll(".inspector-combat b"),b=>b.textContent).join(",")==='+JSON.stringify(expected),'ATK and DEF '+expected);
  }
  for(const [id,style] of [[89631139,'italic'],[76922029,'normal']]){
   await run(query(selector(id))+'.dispatchEvent(new MouseEvent("mouseover",{bubbles:true}))');
   await wait('getComputedStyle(document.querySelector(".card-effect div")).fontStyle==="'+style+'"','monster text '+style);
  }
  report.flavour=true;
  report.stats=true;
  await find('.top-search');
  assert.equal(await run('document.activeElement.spellcheck'),false);
  await run('document.activeElement.blur()');
  await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyDown',key:'é',text:'é'});
  await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyUp',key:'é'});
  await wait('document.querySelector(".top-search").value==="é"','first accented character');
  await run('document.querySelector(".search-clear").click();document.activeElement.blur()');
  await wait('document.querySelectorAll(".card-cell").length===7','restore search');
  report.typeToSearch=true;
  await run('document.querySelector(".rarity-reveal input:not(:checked)")?.click()');
  await sleep(550);
  const firstCard=await rect('.card-cell img.card-hover');
  mouse('mouseMove',firstCard.x+firstCard.width*.5,firstCard.y+firstCard.height*.35);
  await wait('!!document.querySelector(".hover-badge-copy")','visible hover badge');
  assert.equal(await run('getComputedStyle(document.querySelector(".hover-badge-layer")).pointerEvents'),'none');
  assert.ok(await run('parseFloat(document.querySelector(".hover-badge-layer").style.clipPath.slice(6))<document.querySelector(".pool-scroll").getBoundingClientRect().top'));
  assert.equal(await run('(()=>{document.querySelector(".pool-scroll").dispatchEvent(new WheelEvent("wheel",{bubbles:true,deltaY:-10}));return !document.querySelector(".hover-badge-layer")})()'),true);
  await wait('!!document.querySelector(".hover-badge-layer")','restore badge at rest');
  mouse('mouseMove',1,1);
  await wait('!document.querySelector(".hover-badge-layer")','leave hovered card');
  report.hoverBadges=true;
  await screen('deck');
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
  for(const [id] of prints.slice(-2)){
   await run(query(selector(id))+'.scrollIntoView({block:"center"})');
   await open(selector(id));await sleep(330);
   const coverage=await run('('+millenniumCoverage.toString()+')()');
   assert.equal(coverage,true,'Millennium coating must include type, artwork, paper and frame');
   await capture('millennium-'+id);
   await close();await wait('!document.querySelector(".rg-view")','close Millennium');
  }
  report.millennium=true;
  assert.equal(await run('localStorage.getItem("deckName")'),'DraftDeck');
  assert.equal(await run('localStorage.getItem("deckPath")===window.electronAPI.startup.downloads'),true);
  report.saveDefaults=true;
  await run('document.querySelector(".action-settings").click()');
  await wait('!!document.querySelector("button.coffee")','Ko-fi');
  await sleep(450);
  await run('document.querySelector(".coffee").scrollIntoView({block:"center"})');
  assert.ok((await rect('.coffee svg')).height>=40);
  assert.ok(Math.abs((await rect('.fps-settings i')).right-(await rect('.total-data')).right)<1,'FPS alignment');
  assert.ok((await rect('.coffee-note svg')).height>15);
  assert.equal(await run('getComputedStyle(document.querySelector(".coffee")).backgroundRepeat'),'no-repeat');
  assert.ok((await rect('.operation-row [role=group]')).right<=(await rect('.fps-settings')).left);
  assert.equal(await run('Array.from(document.querySelectorAll(".operation-row [role=group]"),g=>g.scrollWidth<=g.clientWidth+1).every(Boolean)'),true);
  await capture('settings');
  assert.equal(await run('!!document.querySelector(".operation-row .fps-settings button")&&!document.querySelector(".fps-settings small")'),true);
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
  assert.equal(await run('!!document.querySelector(".settings-update-btn")'),false);
  const op='.operation-row [role=group] button';
  const original=await run('document.documentElement.dataset.operation');
  for(const name of ['speed','performance',original]){
   await run('document.querySelectorAll("'+op+'")['+(name==='speed'?0:1)+'].click()');
   await wait('document.documentElement.dataset.operation==="'+name+'" && getComputedStyle(document.querySelector("'+op+'[aria-pressed=true]")).backgroundImage.includes("gradient")','operating mode');
  }
  await run('document.querySelector(".fps-settings button").click()');
  await wait('/[0-9]+ FPS/.test(document.querySelector(".frame-meter")?.textContent)','frame meter');
  await run('document.querySelector(".fps-settings button").click()');
  await run('document.querySelector(".language-trigger").click()');
  await wait('document.querySelectorAll(".language-option-list button").length===5','language list');
  await run('document.querySelector(".language-option-list .flag-fr").closest("button").click()');
  await wait('/[0-9]/.test(document.querySelector(".language-confirm small")?.textContent)','French download size');
  await run('document.querySelector(".language-confirm button").click();document.querySelector(".language-trigger").click()');
  assert.equal(await run('window.electronAPI.languageStatus().then(s=>s.languages.find(l=>l.code==="fr").installed)'),false);
  report.settings=true;
  await run('document.querySelector(".settings-panel__close").click()');
  await run('document.querySelectorAll(".app-tab")[0].click()');await sleep(550);
  await find('.top-search');
  await run('document.activeElement.blur()');
  await screen('packs');
  await run('document.querySelector(".rg-switch").click()');
  await wait('document.querySelector(".rg-card canvas[data-backend]")','gallery');
  await sleep(760);
  await screen('gallery');
  assert.equal(await run('Array.from(document.querySelectorAll(".rg-sample+output"),e=>e.textContent).every(v=>/^[0-9.,\\s]+%$/.test(v))'),true);
  await run('document.querySelector(".rg-scroll").scrollTop=72');
  await sleep(420);
  const galleryState=()=>run('(()=>{const page=document.querySelector(".rg-scroll");return [page.scrollTop,...Array.from(page.querySelectorAll(".rg-card img"),i=>i.src)]})()');
  const first=await galleryState();
  for(const tab of [1,0]){
   await run('document.querySelectorAll(".app-tab")['+tab+'].click()');
   await sleep(110);
   assert.equal(await run('!document.querySelector(".section-slider").getAnimations().some(a=>a.transitionProperty==="transform"&&a.playState==="running")||![...document.querySelectorAll(".app-scrollbar[data-page]")].some(b=>b.offsetHeight)'),true);
   await sleep(430);
   await wait('!document.querySelector(".app-scrollbars").hasAttribute("data-moving")','scrollbar recovery');
  }
  report.transitions=true;
  assert.deepEqual(await galleryState(),first);
  await run('document.querySelector(\'.rg-sample [aria-label="Info Ultra Rare"]\').click()');
  await wait('document.querySelector(".rg-product-info")','catalog');
  await find('.rg-catalog input');
  await win.webContents.insertText('e');
  await wait('document.querySelector(".rg-catalog input").value==="e"','search');
  await run('document.querySelector(".catalog-order").click()');
  await sleep(250);
  await run('document.querySelector(".rg-product-row h3").click();document.querySelector(".rg-catalog article").scrollTop=85');
  await sleep(250);
  const state=()=>run('(()=>{const box=document.querySelector(".rg-catalog");return [box.querySelector("input").value,box.querySelector(".catalog-order").innerText,box.querySelector("h3").ariaExpanded,box.querySelector("article").scrollTop]})()');
  await wait('document.querySelector(".rg-prints button img")?.naturalWidth>0','gallery print grid');
  assert.ok((await rect('.rg-prints button')).width<=135,'Oversize gallery print');
  await capture('rarity-info');
  const before=await state();
  await run('document.querySelector(".rg-product-info").click()');
  await wait('document.querySelector(".pack-pool-popover.rg-nested .pool-preview img")?.naturalWidth>0','nested product');
  await find('.pack-pool-popover input');
  await wait('document.querySelector(".pool-thumbs .print-wrap img")?.naturalWidth>0','product print grid');
  assert.ok((await rect('.pool-thumbs .print-wrap')).width<120,'Oversize product print');
  await capture('product');
  const thumb='.pool-thumbs .print-wrap img';
  const big='getComputedStyle(document.querySelector(".pool-preview img")).transform';
  const thumbRect=await rect(thumb);
  mouse('mouseMove',thumbRect.x+thumbRect.width*.65,thumbRect.y+thumbRect.height*.5);
  await sleep(80);
  mouse('mouseMove',thumbRect.x+thumbRect.width*.2,thumbRect.y+thumbRect.height*.35);
  await wait(big+'.startsWith("matrix3d")','product preview tilt');
  mouse('mouseMove',1,1);
  await wait(big+'==="none"','product preview reset');
  report.productTilt=true;
  await run('document.activeElement.blur();const clip=new DataTransfer();clip.setData("text/plain","àè");document.body.dispatchEvent(new ClipboardEvent("paste",{clipboardData:clip,bubbles:true,cancelable:true}))');
  await wait('document.querySelector(".pack-pool-popover input").value==="àè"','nested paste');
  await close();
  await wait('!document.querySelector(".pack-pool-popover")','return to gallery info');
  assert.deepEqual(await state(),before);
  await close();
  report.gallery=true;
  return report;
 }finally{
  await sleep(650);
  await save(session);
 }
};

function millenniumCoverage(){
 const src=document.querySelector('.rg-front canvas');
 const w=src.width,h=src.height,ctx=new OffscreenCanvas(w,h).getContext('2d');
 ctx.drawImage(src,0,0);
 const data=ctx.getImageData(0,0,w,h).data;
 for(let i=3;i<data.length;i+=4)if(data[i]<250)return false;
 return true;
}
async function sampleAlpha(id){
 const src=document.querySelector('.rg-front canvas');
 const {width:w,height:h}=src;
 const ctx=new OffscreenCanvas(w,h).getContext('2d');
 ctx.drawImage(src,0,0);
 const bytes=ctx.getImageData(0,0,w,h).data;
 let expected;
 if(id!==76922029){
  const small=id===53129443,ew=small?154:390,eh=small?161:119;
  const atlas=await createImageBitmap(new Blob([await window.electronAPI.foilAtlas()],{type:'image/png'}));
  ctx.clearRect(0,0,w,h);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(atlas,small?0:1024,0,1024,1024,(405-ew/2)*w/813,(1000-eh/2)*h/1185,ew*w/813,eh*h/1185);
  atlas.close();
  expected=ctx.getImageData(0,0,w,h).data;
 }
 let ink=0,stray=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x+.5)*813/w,v=(y+.5)*1185/h;
  const a=bytes[4*(y*w+x)+3];
  if(a<2)continue;
  if(id===76922029){
   if(v>64&&v<124&&u>61&&u<410)ink++;
   if(v>64&&v<124&&u>427&&u<666)stray++;
  }else if(v>899&&v<1100&&u>65&&u<748){
   // The original alpha is the oracle, with two pixels for different resamplers.
   let onMark=false;
   for(let j=y-2;j<=y+2&&!onMark;j++)for(let k=x-2;k<=x+2;k++){
    if(expected[4*(j*w+k)+3]){onMark=true;break;}
   }
   if(!onMark)stray++;
   else ink++;
  }
 }
 const covered=(x,y)=>bytes[(Math.floor(y*h/1185)*w+Math.floor(x*w/813))*4+3]>0;
 if(id!==76922029&&src.dataset.backend==='webgl2'&&(!covered(634,91)||!covered(160,863)||!covered(503,1140)))throw Error('Missing full-sheet coverage');
 return {backend:src.dataset.backend,ink,stray};
}
