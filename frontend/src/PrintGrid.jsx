import React,{useLayoutEffect,useRef,useState} from 'react';

// Size every strip from the real grid tracks. Empty strips occupy exactly
// the same space so scrolling to a distant print does not shift the list.
function Strip({height,cols,cards,start,end,render}){
 const ref=useRef();
 const [visible,show]=useState(false);
 useLayoutEffect(()=>{
  const io=new IntersectionObserver(([e])=>show(e.isIntersecting),{
   root:ref.current.closest('.pool-list,.rg-catalog article'),rootMargin:'500px 0px'
  });
  io.observe(ref.current);return ()=>io.disconnect();
 },[]);
 return <div ref={ref} className="print-strip" style={{height,gridTemplateColumns:'repeat('+cols+',minmax(0,1fr))'}}>{visible&&cards.slice(start,end).map(render)}</div>;
}
export default React.memo(function PrintGrid({cards,render,className}){
 const ref=useRef();
 const [size,resize]=useState(null);
 useLayoutEffect(()=>{
  const el=ref.current;
  const measure=()=>{
   const css=getComputedStyle(el),cols=css.gridTemplateColumns.split(' ').length;
   const gap=parseFloat(css.columnGap)||0;
   const step=(el.clientWidth+gap)/cols-gap;
   if(step>0)resize(prev=>prev?.cols===cols&&prev.step===step?prev:{cols,step,gap});
  };
  measure();
  const ro=new ResizeObserver(measure);ro.observe(el);
  return ()=>ro.disconnect();
 },[]);
 const strips=[];
 if(size){
  const {cols,step,gap}=size;
  for(let i=0;i<cards.length;i+=cols*4){
   const end=Math.min(cards.length,i+cols*4),rows=Math.ceil((end-i)/cols);
   strips.push(<Strip key={i} cols={cols} start={i} end={end} height={rows*(step*1185/813+gap)-gap} cards={cards} render={render}/>);
  }
 }
 return <div ref={ref} className={className+' print-grid'}>{strips}</div>;
});
