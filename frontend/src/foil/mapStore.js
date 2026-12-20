// Store derived channels only. A different crop, print revision or language
// cannot reuse stale geometry even when the file URL is unchanged.
let db;
function request(r){
 return new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
}
async function open(){
 if(!db){
  const r=indexedDB.open('veylpack-materials',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('atlas').createIndex('t','t');
  db=request(r);
 }
 return db;
}
export async function materialMap(data,pend,compute){
 let key,atlas;
 try{
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  key='m1:'+pend+':'+hash.join('.');
  atlas=await open();
  const cached=await request(atlas.transaction('atlas').objectStore('atlas').get(key));
  if(cached?.pixels?.length===data.length)return cached.pixels;
 }catch{ return compute(); }
 const pixels=compute();
 try{
  const tx=atlas.transaction('atlas','readwrite'),store=tx.objectStore('atlas');
  store.put({pixels,t:Date.now()},key);
  const count=await request(store.count());
  if(count>96){
   const expired=await request(store.index('t').getAllKeys(null,count-88));
   for(const k of expired)store.delete(k);
  }
 }catch{ /* Storage pressure must not prevent rendering. */ }
 return pixels;
}
