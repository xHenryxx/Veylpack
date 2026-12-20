// Work on display copies only, in the coordinates of the standard 813x1185 frame.
module.exports=function clearPrintBand(data,{width:w,height:h,channels:n}){
 if(Math.abs(w/h-813/1185)>.025)return;
 const top=Math.round(h*1127/1185),bottom=Math.round(h*1155/1185);
 const start=Math.round(w*31/813),end=Math.round(w*785/813);
 for(let y=top+1;y<bottom;y++){
  const t=(y-top)/(bottom-top);
  // Soften vertical streaks while preserving the original bevel at both edges.
  const blend=4*t*(1-t);
  const radius=Math.max(1,Math.round(w*.006*blend));
  for(let x=start;x<end;x++)for(let c=0;c<3;c++){
   const k=x*n+c;
   const line=offset=>data[top*w*n+offset]*(1-t)+data[bottom*w*n+offset]*t;
   const near=Math.min(radius,x-start,end-x-1)*n;
   const base=line(k);
   const texture=(line(k-near)+line(k+near)-2*base)*.32;
   const grain=((Math.imul(x*3127+y*1721,2654435761)>>>28)-7.5)*.4;
   data[y*w*n+k]=Math.max(0,Math.min(255,Math.round(base+blend*(texture+grain))));
  }
 }
};
