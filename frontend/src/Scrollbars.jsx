import {useEffect} from 'react';
// Native scrolling stays on the original element; only its handle is custom.
export function useScrollbars(){useEffect(()=>{
 const host=document.createElement('div');host.className='app-scrollbars';document.body.append(host);
 const bars=new Map();let frame=0,drag=null,dirty=true;const scanRoots=new Set([document.getElementById('root')]);
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
 const resize=new ResizeObserver(schedule);
 const end=()=>{drag=null;document.documentElement.classList.remove('scrollbar-grabbing');};
 // The handles live outside the translated slider. Invalidate their page
 // geometry before the first moving frame, including a reversed tab drag.
 const slider=document.querySelector('.section-slider');
 const shell=slider.parentElement;
 const changing=()=>{host.toggleAttribute('data-moving',true);end();schedule();};
 const transition=event=>{
  if(event.target===slider&&event.propertyName==='transform')changing();
 };
 const motion=new MutationObserver(changing);
 motion.observe(shell,{attributes:true,attributeFilter:['class']});
 motion.observe(slider,{attributes:true,attributeFilter:['style']});
 const events=['transitionrun','transitionend','transitioncancel'];
 for(const type of events)slider.addEventListener(type,transition);
 const sync=()=>{frame=0;
 const moving=!!slider.style.transform||slider.getAnimations().some(a=>a.transitionProperty==='transform'&&a.playState==='running');
 const owner=shell.classList.contains('section-packs')?'packs':'deck';
 if(dirty){dirty=false;const candidates=new Set();for(const root of scanRoots){if(!root?.isConnected)continue;candidates.add(root);root.querySelectorAll?.('*').forEach(e=>candidates.add(e));}scanRoots.clear();for(const e of candidates){if(e.closest('.pack-pool-popover')||bars.has(e)||e.matches('button,img,canvas,span,svg,svg *,.deck-editor,.scroll-select,.rg-prints,.rg-grid,.rg-grid>div,.rg-sample')||e.clientHeight<25)continue;const s=getComputedStyle(e);if(!/(auto|scroll)/.test(s.overflowY+s.overflowX))continue;const list=[];for(const axis of ['y','x']){if(axis==='x'&&e.closest('.card-inspector'))continue;const rail=document.createElement('div'),thumb=document.createElement('div');rail.className='app-scrollbar axis-'+axis;rail.dataset.scrollOwner=e.matches('.pool-scroll')?'pool':e.matches('.pack-simulator-page,.packs-section')?'packs':'other';const page=e.closest('.app-section');if(page)rail.dataset.page=page.classList.contains('packs-section')?'packs':'deck';thumb.className='app-scrollbar-thumb';rail.append(thumb);host.append(rail);rail.addEventListener('mousedown',ev=>ev.stopPropagation());rail.addEventListener('click',ev=>ev.stopPropagation());rail.addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();document.dispatchEvent(new CustomEvent('scrollbar-interaction',{detail:{scrollTarget:e}}));const r=rail.getBoundingClientRect(),t=thumb.getBoundingClientRect(),vertical=axis==='y',p=vertical?ev.clientY:ev.clientX,start=vertical?r.top:r.left,len=vertical?r.height:r.width,size=vertical?t.height:t.width;drag={e,axis,rail,offset:ev.target===thumb?p-(vertical?t.top:t.left):size/2,len,size,start};rail.setPointerCapture(ev.pointerId);document.documentElement.classList.add('scrollbar-grabbing');move(ev);});rail.addEventListener('pointermove',ev=>{if(drag?.rail===rail)move(ev);});rail.addEventListener('pointerup',end);rail.addEventListener('lostpointercapture',end);list.push({rail,thumb,axis});}bars.set(e,list);resize.observe(e);}}
 const panels=[...document.querySelectorAll('[role=listbox],.import-panel,.save-panel,.settings-panel,.pack-pool-popover,.rg-catalog,.rg-view')].map(panel=>[panel,panel.getBoundingClientRect()]);
 const writes=[];
 for(const [e,list] of bars){if(!e.isConnected){list.forEach(b=>b.rail.remove());bars.delete(e);resize.unobserve(e);continue;}
 const page=list[0]?.rail.dataset.page;
 if(page&&(moving||page!==owner)){for(const b of list)if(!b.rail.hidden)b.rail.hidden=true;continue;}
 const r=e.getBoundingClientRect(),s=getComputedStyle(e);let top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right);for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const ps=getComputedStyle(p);if(/hidden|auto|scroll|clip/.test(ps.overflow)){const pr=p.getBoundingClientRect();top=Math.max(top,pr.top);bottom=Math.min(bottom,pr.bottom);left=Math.max(left,pr.left);right=Math.min(right,pr.right);}}
 for(const b of list){const vertical=b.axis==='y',view=vertical?e.clientHeight:e.clientWidth,total=vertical?e.scrollHeight:e.scrollWidth,position=vertical?e.scrollTop:e.scrollLeft,len=vertical?bottom-top:right-left;const obscured=panels.some(([panel,pr])=>{if(panel.contains(e))return false;return pr.width>0&&pr.height>0&&pr.left<right&&pr.right>right-14&&pr.top<bottom&&pr.bottom>top;});const visible=!obscured&&/(auto|scroll)/.test(vertical?s.overflowY:s.overflowX)&&total>view+1&&len>24&&right-left>10&&bottom-top>10&&s.visibility!=='hidden'&&e.getClientRects().length; if(!visible&&b.rail.hidden)continue;
 writes.push(()=>{b.rail.hidden=!visible;if(!visible)return;const size=Math.min(len,Math.max(24,len*view/total));Object.assign(b.rail.style,{top:(vertical?top:bottom-8)+'px',left:(vertical?right-(e.matches('.pool-scroll')?6:e.matches('.pack-simulator-page,.packs-section')?14:8):left)+'px',width:(vertical?8:len)+'px',height:(vertical?len:8)+'px'});Object.assign(b.thumb.style,vertical?{height:size+'px',width:'100%',transform:'translateY('+position/(total-view)*(len-size)+'px)'}:{width:size+'px',height:'100%',transform:'translateX('+position/(total-view)*(len-size)+'px)'});});}}
 for(const write of writes)write();
 host.toggleAttribute('data-moving',moving);
 };
 const move=ev=>{if(!drag)return;const {e,axis,start,len,size,offset}=drag,p=axis==='y'?ev.clientY:ev.clientX,ratio=Math.max(0,Math.min(1,(p-start-offset)/Math.max(1,len-size)));if(axis==='y')e.scrollTop=ratio*(e.scrollHeight-e.clientHeight);else e.scrollLeft=ratio*(e.scrollWidth-e.clientWidth);};
 const observer=new MutationObserver(records=>{let changed=false;for(const r of records){if(host.contains(r.target))continue;for(const node of r.addedNodes){if(node.nodeType===1&&!node.matches('.hover-badge-layer,.drag-ghost,.app-scrollbars')){scanRoots.add(node);changed=true;}}if(r.removedNodes.length)changed=true;}if(changed){dirty=true;schedule();}});observer.observe(document.body,{childList:true,subtree:true});const navObserver=new MutationObserver(schedule);navObserver.observe(document.querySelector('.unified-navbar'),{attributes:true});for(const type of ['scroll','resize','click','transitionend'])window.addEventListener(type,schedule,true);window.addEventListener('blur',end);schedule();
 return()=>{motion.disconnect();for(const type of events)slider.removeEventListener(type,transition);cancelAnimationFrame(frame);observer.disconnect();navObserver.disconnect();resize.disconnect();for(const type of ['scroll','resize','click','transitionend'])window.removeEventListener(type,schedule,true);window.removeEventListener('blur',end);end();host.remove();};
},[]);}
