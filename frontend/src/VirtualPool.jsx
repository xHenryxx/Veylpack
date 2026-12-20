import {useLayoutEffect,useState} from 'react';
// Keep nearby rows mounted; padding retains the complete native scroll range.
export function usePoolWindow(cards,scrollRef){
 const [range,setRange]=useState({start:0,end:80,top:0,bottom:0});
 useLayoutEffect(()=>{const view=scrollRef.current?.view,grid=view?.querySelector('.card-grid');if(!view||!grid)return;let frame=0;
 const measure=()=>{frame=0;const css=getComputedStyle(grid),cols=Math.max(1,css.gridTemplateColumns.split(' ').filter(Boolean).length),cell=grid.querySelector('.card-cell'),height=cell?.getBoundingClientRect().height||190,stride=height+(parseFloat(css.rowGap)||0),rows=Math.ceil(cards.length/cols),visible=Math.ceil(view.clientHeight/stride)+6;const first=cards.length<200?0:Math.min(Math.max(0,rows-visible),Math.max(0,Math.floor(Math.max(0,view.scrollTop-10)/stride)-3));const last=cards.length<200?rows:Math.min(rows,first+visible),next={start:first*cols,end:Math.min(cards.length,last*cols),top:first*stride,bottom:Math.max(0,rows-last)*stride};setRange(old=>Object.keys(next).every(k=>next[k]===old[k])?old:next);};
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};const ro=new ResizeObserver(schedule);ro.observe(view);ro.observe(grid);view.addEventListener('scroll',schedule,{passive:true});window.addEventListener('appearance',schedule);measure();return()=>{cancelAnimationFrame(frame);ro.disconnect();view.removeEventListener('scroll',schedule);window.removeEventListener('appearance',schedule);};
 },[cards,scrollRef]);
 useLayoutEffect(()=>{document.dispatchEvent(new Event('pool-window-change'));},[range]);
 return {...range,items:cards.slice(range.start,range.end),next:cards[range.end]?.uid||''};
}
