import {useLayoutEffect,useState} from 'react';
export default function useAnchoredPanel(anchor,{importPanel=false,wide=false}={}){
 const [style,setStyle]=useState({});
 useLayoutEffect(()=>{
  const place=()=>{let r=anchor.current?.getBoundingClientRect();if(!r)return;if(!r.width)r=document.querySelector('.command-toggle')?.getBoundingClientRect()||r;const toolbar=document.querySelector('.deck-toolbar-shell')?.getBoundingClientRect();const editor=document.querySelector('.deck-editor')?.getBoundingClientRect();let width=Math.min(importPanel?460:wide?438:390,innerWidth-16),top=r.bottom+8;
   // A narrow viewport cannot fit beside BANLIST: place below its entire toolbar.
   if(importPanel&&document.querySelector('.section-main')&&toolbar){if(editor&&innerWidth-editor.left>=300)width=Math.min(width,innerWidth-editor.left-8);else top=Math.max(top,toolbar.bottom+8);}
   setStyle({position:'fixed',top,left:Math.max(8,innerWidth-width-8),width,...(importPanel?{height:Math.min(600,Math.max(150,innerHeight-top-8))}:{}),maxHeight:Math.max(150,innerHeight-top-8)});
  };place();window.addEventListener('resize',place);const observer=new ResizeObserver(place);if(anchor.current)observer.observe(anchor.current);const toolbar=document.querySelector('.deck-toolbar-shell');if(toolbar)observer.observe(toolbar);return()=>{window.removeEventListener('resize',place);observer.disconnect();};
 },[anchor,importPanel,wide]);return style;
}
