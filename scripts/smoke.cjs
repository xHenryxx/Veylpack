// An isolated, fully synthetic library for the Windows runner.
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const sharp=require('sharp');
(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'Veylpack-smoke-'));
 const data=path.join(root,'ygo-data'),name='Legend of Blue Eyes White Dragon';
 const art=await sharp({create:{width:813,height:1185,channels:3,background:'#48476c'}}).jpeg().toBuffer();
 const cards=[],deckName='Structure Deck: Studio';
 const finishes=['Rare','Super Rare','Ultra Rare','Secret Rare','Ultimate Rare','Premium Gold Rare',
  'Ghost Rare','Quarter Century Secret Rare','Starlight Rare','Millennium Gold Rare','10000 Secret Rare',
  'Pharaoh’s Rare','Collector’s Rare','Gold Rare','Parallel Rare','Rare (Blue)'];
 for(const group of ['products','cards'])await fs.mkdir(path.join(data,group),{recursive:true});
 for(let id=1;id<=45;id++){
  const rarity=id<=30?'Common':id<40?'Rare':'Super Rare';
  cards.push({id,name:'Sample '+id,desc:'Test',type:'Effect Monster',race:'Fairy',attribute:'WIND',level:4,atk:800,def:500,card_images:[{id}],card_sets:[{set_name:name,set_rarity:rarity,set_code:'LOB-'+id}]});
  if(id<=finishes.length)cards.at(-1).card_sets.push({set_name:deckName,set_rarity:finishes[id-1],set_code:'VIS-'+id});
  await fs.writeFile(path.join(data,'cards',id+'.jpg'),art);
 }
 await fs.writeFile(path.join(data,'cards.json'),JSON.stringify({data:cards}));
 await fs.writeFile(path.join(data,'products.json'),JSON.stringify([{set_code:'LOB',set_name:name,tcg_date:'2002-03-08',set_image:'LOB.jpg',image:'/data/products/LOB.jpg'},{set_code:'VIS',set_name:deckName,tcg_date:'2026-01-02',image:'/data/products/LOB.jpg',set_image:'LOB.jpg'}]));
 await fs.writeFile(path.join(data,'products','LOB.jpg'),art);
 const {status,error}=spawnSync(path.resolve('out/win-unpacked/Veylpack.exe'),[],{timeout:100000,env:{...process.env,YGO_PROFILE:root,YGO_SELF_TEST:'1',VEYLPACK_OPENING_TEST:JSON.stringify(finishes)},windowsHide:true,stdio:'inherit'});
 if(status!==0)throw error||Error(await fs.readFile(path.join(root,'verification/error.txt'),'utf8').catch(()=>String(status)));
 const result=JSON.parse(await fs.readFile(path.join(root,'verification/result.json')));
 if(!result.openedNine||!result.packaged||result.errors.length)throw Error(JSON.stringify(result));
 console.log(result);
})().catch(error=>{console.error(error);process.exitCode=1;});
