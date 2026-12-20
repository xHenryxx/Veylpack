const SOURCES={MODERN:{date:'2026-10-19',url:'https://www.yugioh-card.com/en/limited/list_2026-10-19/'},GENESYS:{date:'2026-11-22',url:'https://yugiohblog.konami.com/2026/genesys/glorious-victors-points-update/'}};
async function officialRevision(key){
 const read=async url=>{const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Banlist date unavailable');return response.text();};
 if(key==='MODERN'){const html=await read('https://www.yugioh-card.com/en/limited/');const match=html.match(/\/limited\/list_(\d{4}-\d{2}-\d{2})\//);if(match)return match[1];}
 if(key==='GENESYS'){
  const html=await read(`https://yugiohblog.konami.com/${new Date().getUTCFullYear()}/genesys/`);const links=[...html.matchAll(/href=["'](https:\/\/yugiohblog\.konami\.com\/\d{4}\/genesys\/[^"']*points-update[^"']*)["']/gi)].map(m=>m[1]);
  if(links.length){const article=await read(links[0]);const match=article.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/)||article.match(/<time[^>]*datetime=["'](\d{4}-\d{2}-\d{2})/);if(match)return match[1];}
 }
 return '';
}
module.exports={officialRevision,SOURCES};
async function fetchGenesysLines(){
 const response=await fetch('https://www.yugioh-card.com/en/genesys/',{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Genesys source unavailable');const html=await response.text();
 const clean=s=>s.replace(/<[^>]*>/g,'').replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;|&#039;/g,"'").replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
 const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>clean(c[1]))).filter(c=>c.length>=2&&/^\d+$/.test(c[1])&&Number(c[1])>0).map(c=>c[0]+'\t'+Number(c[1]));
 if(rows.length<50||!rows.some(r=>r.startsWith('Abyss Dweller\t')))throw Error('Incomplete Genesys points table');return [...new Set(rows)].sort();
}
module.exports.fetchGenesysLines=fetchGenesysLines;
