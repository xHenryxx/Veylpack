'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {hash}=require('../desktop/distribution.cjs');
const {start}=require('../desktop/updater.cjs');
const {blocks}=require('../desktop/installer.cjs');

const bytes=Buffer.from('a verified installer');
const item=(file='Veylpack_Setup.exe',data=bytes)=>({file,size:data.length,sha256:hash(data),
 url:'https://github.com/xHenryxx/Veylpack/releases/download/v4.1.1/'+file});
async function fixture(t,payload=item()){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'Veylpack-start-'));
 t.after(()=>fs.rm(folder,{recursive:true,force:true}));
 const statuses=[],launches=[];
 const run=options=>start({current:'4.1.0',folder,language:'it',emit:s=>statuses.push(s),
  discover:async()=>({version:'4.1.1',files:[payload]}),launch:async(...args)=>launches.push(args),
  fetchFile:async()=>new Response(bytes),choose:async()=>{throw Error('Unexpected error screen')},...options});
 return {run,folder,statuses,launches};
}

test('cached, offline and unverified launches continue without an installer',async t=>{
 const {run,statuses,launches}=await fixture(t);
 const release={version:'4.1.0'};
 assert.deepEqual(await run({discover:async()=>release}),{release});
 assert.deepEqual(await run({discover:async()=>{throw Error('Signature mismatch')}}),{});
 // A pending socket keeps the process alive while the manifest timeout fires.
 const timer=setTimeout(()=>{},1000);
 try{
  assert.deepEqual(await run({timeout:10,discover:signal=>new Promise((_,reject)=>{
   signal.addEventListener('abort',()=>reject(signal.reason));
  })}),{});
 }finally{clearTimeout(timer);}
 assert.deepEqual(statuses.map(s=>s.phase),['checking','checking','checking']);
 assert.equal(launches.length,0);
});

test('interrupted setup waits for a decision, retries from its partial file, then exits to helper',async t=>{
 const {run,folder,statuses,launches}=await fixture(t);
 const choice=Promise.withResolvers(),waiting=Promise.withResolvers();
 let requests=0,finished=false;
 const session=run({choose:()=>{waiting.resolve();return choice.promise;},fetchFile:async(_,opts)=>{
  assert.ok(opts.signal instanceof AbortSignal);
  if(!requests++)return new Response(bytes.subarray(0,4));
  assert.equal(opts.headers.Range,'bytes=4-');
  return new Response(bytes.subarray(4),{status:206,headers:{'content-range':'bytes 4-19/20'}});
 }}).then(result=>{finished=true;return result});
 await waiting.promise;
 assert.equal(finished,false);
 assert.equal(launches.length,0);
 assert.equal(statuses.at(-1).phase,'failed');
 assert.deepEqual(await fs.readFile(path.join(folder,item().file+'.part')),bytes.subarray(0,4));
 choice.resolve('retry');
 assert.deepEqual(await session,{quit:true});
 assert.deepEqual(statuses.filter(s=>s.phase==='preparing').map(s=>s.percent),[0,20,0,100]);
 assert.equal(statuses.at(-1).phase,'installing');
 assert.deepEqual(launches,[[folder,[String(process.pid),hash(bytes),'setup','-','it']]]);
 assert.equal(requests,2);
});

test('portable reuses existing blocks and passes the original launcher hash',async t=>{
 const base=Buffer.alloc(180000,9),payload=Buffer.concat([base,bytes]);
 const target={...item('Veylpack.exe',payload),blocks:[...blocks(base),...blocks(bytes)]};
 const {run,folder,launches,statuses}=await fixture(t,target);
 const portable=path.join(folder,'my-launcher.exe');
 await fs.writeFile(portable,base);
 const result=await run({portable,fetchFile:async(_,opts)=>{
  assert.equal(opts.headers.Range,'bytes=180000-180019');
  return new Response(bytes,{status:206,headers:{'content-range':'bytes 180000-180019/180020'}});
 }});
 assert.equal(result.quit,true);
 assert.equal(statuses[2].percent,99);
 assert.deepEqual(await fs.readFile(path.join(folder,'Veylpack.exe')),payload);
 assert.deepEqual(launches[0][1].slice(1),[hash(payload),'portable',hash(base),'it']);
});

test('corrupt downloads cannot launch and a rejected digest cannot restart a loop',async t=>{
 const {run,folder,launches,statuses}=await fixture(t);
 const corrupt=Buffer.alloc(bytes.length);
 for(const action of ['quit','offline']){
  const result=await run({fetchFile:async()=>new Response(corrupt),choose:async()=>action});
  assert.equal(result.quit,action==='quit');
  assert.equal(statuses.at(-1).phase,'failed');
  await assert.rejects(fs.access(path.join(folder,item().file)));
 }
 await fs.writeFile(path.join(folder,'rejected'),hash(bytes));
 assert.deepEqual(await run(),{});
 assert.equal(launches.length,0);
});

test('failed helper launch uses verified local bytes for retry',async t=>{
 const {run}=await fixture(t);
 let downloads=0,tries=0;
 const result=await run({fetchFile:async()=>{downloads++;return new Response(bytes);},
  launch:async()=>{if(!tries++)throw Error('busy')},choose:async()=>'retry'});
 assert.equal(result.quit,true);
 assert.equal(downloads,1);
 assert.equal(tries,2);
});

test('first-start note, progress, error actions and Ko-fi note are localized in every language',async()=>{
 const code=await fs.readFile('desktop/startup.js','utf8');
 const notes=require('../frontend/src/i18n/ui.json')['Ti piace Veylpack?'];
 for(const lang of ['en','it','fr','pt','de']){
  let update,decision;
  const nodes={nav:{children:['retry','offline','quit'].map(action=>({dataset:{action}})),firstElementChild:{focus(){}}},
   progress:{removeAttribute(){delete this.value},setAttribute(){}},p:{},output:{},small:{}};
  vm.runInNewContext(code,{URLSearchParams,location:{search:'?lang='+lang},
   document:{documentElement:{},querySelector:name=>nodes[name]},
   window:{startup:{onStatus:fn=>{update=fn},choose:action=>{decision=action}}}});
  update({phase:'initial'});
  assert.ok(nodes.small.textContent.length);
  for(const phase of ['checking','library','graphics','collection','starting','installing','failed']){
   update({phase});
   assert.ok(nodes.p.textContent.length);
   assert.equal(nodes.small.textContent,'');
   assert.equal(nodes.progress.value,undefined);
   assert.equal(nodes.nav.hidden,phase!=='failed');
  }
  for(const button of nodes.nav.children){
   assert.ok(button.textContent.length);button.onclick();assert.equal(decision,button.dataset.action);
  }
  update({phase:'preparing',version:'4.1.1',percent:42});
  assert.equal(nodes.progress.value,42);
  assert.equal(nodes.output.textContent,'42%');
  assert.equal(nodes.small.textContent,'Veylpack 4.1.1');
  assert.ok(notes[lang].endsWith('♡'));
 }
});

test('production tooling refuses unsigned candidates before preparing or uploading',()=>{
 for(const op of ['prepare','draft']){
  for(const candidate of ['0','1']){
   const child=spawnSync(process.execPath,['scripts/release.cjs',op],{encoding:'utf8',
    env:{...process.env,VEYLPACK_CANDIDATE:candidate,CERTUM_ENABLED:'false'}});
   assert.notEqual(child.status,0);
   assert.match(child.stderr,candidate==='1'?/Local candidate only/:/Production signing disabled/);
  }
 }
});

test('cache maintenance tolerates an atomic rename during the first cover transfer',async t=>{
 const {folder}=await fixture(t);
 const {cleanCache}=require('../desktop/profile.cjs');
 const covers=path.join(folder,'covers');
 await fs.mkdir(covers);
 const temporary=path.join(covers,'cover.webp.11111111-2222-3333-4444-555555555555.tmp');
 await fs.writeFile(temporary,bytes);
 const lstat=fs.lstat;
 const stat=t.mock.method(fs,'lstat',async(file,...args)=>{
  if(file===temporary)await fs.rename(temporary,path.join(covers,'cover.webp'));
  return lstat(file,...args);
 });
 await cleanCache(folder);
 assert.ok(stat.mock.callCount()>0);
 assert.deepEqual(await fs.readFile(path.join(covers,'cover.webp')),bytes);
});

test('Windows signing scripts parse and refuse an unapproved or unsigned build',{skip:process.platform!=='win32'},()=>{
 const guard=`
  $ErrorActionPreference='Stop'
  foreach($file in 'scripts/simplysign.ps1','scripts/authenticode.ps1','scripts/verify-signed-build.ps1'){
   $errors=$null
   $null=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path $file),[ref]$null,[ref]$errors)
   if($errors.Count){throw $errors[0]}
  }
  foreach($file in 'scripts/simplysign.ps1','scripts/verify-signed-build.ps1'){
   try {& $file 'out';throw 'Unexpected acceptance'}
   catch {if($_.Exception.Message -notlike 'Signing is disabled*'){throw}}
  }
  # Even a trusted Windows binary cannot impersonate the expected signer.
  $env:CERTUM_THUMBPRINT='0'*40
  $env:CERTUM_SUBJECT='TEST ONLY'
  $tmp=[IO.Directory]::CreateTempSubdirectory('VeylpackAuthTest-').FullName
  $copy=Join-Path $tmp 'Veylpack.exe'
  try {
   Copy-Item -LiteralPath (Get-Process -Id $PID).Path -Destination $copy
   try {./scripts/authenticode.ps1 outer $tmp;throw 'Accepted wrong publisher'}
   catch {if($_.Exception.Message -notlike 'Invalid publisher or timestamp*'){throw}}
  } finally {
   if(Test-Path -LiteralPath $copy){Remove-Item -LiteralPath $copy -Force}
   [IO.Directory]::Delete($tmp)
  }
 `;
 const result=spawnSync('pwsh',['-NoProfile','-NonInteractive','-Command',guard],{
  env:{...process.env,CERTUM_ENABLED:'false',CERTUM_COMPONENTS_APPROVED:'false'},
  encoding:'utf8',windowsHide:true,timeout:60000});
 assert.equal(result.status,0,result.error?.message||result.stderr);
});
