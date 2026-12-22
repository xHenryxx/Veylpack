// Executed inside the synthetic benchmark session, never on a player's collection.
module.exports=async function sampleOpening({quantity,skip}){
 const q=s=>document.querySelector(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
 document.querySelectorAll('.app-tab')[0].click();
 await wait(640);
 const tile=[...document.querySelectorAll('.pack-product-tile')].find(t=>t.querySelector('.pack-caption')?.textContent==='Legend of Blue Eyes White Dragon');
 if(!tile)throw Error('Enable TCG and expand 2002 before the benchmark');
 tile.scrollIntoView({block:'center'});
 const input=tile.querySelector('input');
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(quantity));
 input.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(900);
 const button=q('.packs-open-btn.is-ready');
 if(!button)throw Error('Selection failed');
 const start=performance.now(),gaps=[];
 let ready,first,previous=start,backend,frames=0;
 button.click();
 while(performance.now()-start<30000){
  await new Promise(requestAnimationFrame);
  const now=performance.now(),stage=q('.opening-stage');
  gaps.push(now-previous);previous=now;
  if(stage?.dataset.backend){
   backend=stage.dataset.backend;
   first??=now-start;frames=Number(stage.dataset.frames);
  }
  if(skip)q('.opening-skip')?.click();
  if(q('.opening-results')||document.querySelectorAll('.app-tab')[1].classList.contains('active')){
   ready=now-start;break;
  }
 }
 if(!ready)throw Error('Opening timeout');
 q('.opening-done')?.click();
 const sum=gaps.reduce((x,y)=>x+y,0);
 gaps.sort((a,b)=>b-a);
 const worst=gaps.slice(0,Math.ceil(gaps.length/100));
 const round=x=>+x.toFixed(2);
 return {quantity,skip,first:Math.round(first||0),resultMs:Math.round(ready),backend,frames,
  fps:round(gaps.length*1000/sum),minFps:round(1000/gaps[0]),low1:round(worst.length*1000/worst.reduce((x,y)=>x+y,0)),
  frameTimeMs:round(sum/gaps.length),p99ms:round(worst.at(-1)),samples:gaps.length};
};
