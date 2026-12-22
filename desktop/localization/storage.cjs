const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

function category(file) {
  const pack=file.match(/(?:^|\/)library\/(?:lang|faces)-(en|it|fr|de|pt)-\d+-[a-f0-9]+\.vpk$/);
  if(pack)return pack[1]==='en'?'cards':pack[1];
  if (file === 'portable.exe') return 'portable';
  if (/^(app|runtime|profile\/runtime|\.staging|\.previous)\//.test(file) || file === 'Uninstall.exe') return 'runtime';
  if (/\/languages\/(it|pt|de|fr)\//.test('/' + file)) return file.match(/languages\/(\w+)\//)[1];
  if (/\/(cards|display-en-v\d+)\//.test('/' + file)) return 'cards';
  if (/\/(products|covers)\//.test('/' + file)) return 'products';
  if (/\/ygo-data\/.*\.json$/.test('/' + file) && !file.endsWith('/session.json') || /\/(cards|products)\.json$/.test(file) || file.includes('dynamic-banlists/')) return 'english';
  if (/(^|\/)([^/]*Cache|IndexedDB|CacheStorage|blob_storage|ShaderCache)\//i.test(file) || /\.(tmp|log|part)$/.test(file)) return 'cache';
  return 'other';
}

async function inventory(root, { runtime, portable, helper } = {}) {
  const totals = {cards:0,products:0,runtime:0,portable:0,english:0,cache:0,other:0,runtimeFiles:0,otherFiles:0,languages:{},bytes:0,allocated:0,missed:0,path:root};
  const paths = [root];
  const outside = file => path.relative(root,file).startsWith('..'+path.sep) || path.isAbsolute(path.relative(root,file));
  if (runtime && outside(runtime)) paths.push(runtime);
  if (portable && outside(portable) && /\.exe$/i.test(portable)) paths.push(portable);
  function add(name,size,allocation) {
    const key = category(name);
    if (key.length===2) totals.languages[key]=(totals.languages[key]||0)+size;
    else totals[key]+=size;
    totals.bytes+=size;
    if(allocation<0)totals.allocated=null;
    else if(totals.allocated!==null)totals.allocated+=allocation;
    if(key==='runtime')totals.runtimeFiles++;
    if(['other','english','cache'].includes(key))totals.otherFiles++;
  }
  if(helper && process.platform==='win32'){
    try {
      const {stdout}=await promisify(execFile)(helper,paths,{windowsHide:true,maxBuffer:64*1024*1024});
      for(const row of stdout.trim().split(/\r?\n/)){
        const [length,allocation,name]=row.split('\t');
        if(length==='missed')totals.missed=Number(allocation);
        else if(name)add(name,Number(length),Number(allocation));
      }
      if(totals.missed)totals.allocated=null;
      return totals;
    } catch (error) { console.warn('Using logical file sizes',error.code); }
  }
  const seen=new Set();
  async function visit(item,relative){
    try{
      const meta=await fs.lstat(item);
      if(meta.isSymbolicLink())return;
      if(meta.isDirectory()){
        for(const entry of await fs.readdir(item))await visit(path.join(item,entry),relative+entry+'/');
      }else if(meta.isFile()){
        const key=meta.dev+'-'+meta.ino;
        if(meta.nlink>1 && seen.has(key))return;
        if(meta.nlink>1)seen.add(key);
        add(relative.slice(0,-1),meta.size,-1);
      }
    }catch{totals.missed++;}
  }
  for(const item of paths)await visit(item,item===root?'':item===portable?'portable.exe/':'runtime/');
  return totals;
}
module.exports={inventory};
