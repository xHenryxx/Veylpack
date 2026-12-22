'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {zipSync,unzipSync}=require('fflate');
process.chdir(path.join(__dirname,'..'));
const entries={};
function add(file){
 const bytes=fs.readFileSync(file);
 if(bytes.length>2000000)throw Error('Unexpected size: '+file);
 if(!/\.ico$|\.png$/.test(file)&&/(?:[A-Z]:[\\/]+Users[\\/]|-----BEGIN (?:OPENSSH|RSA|EC) PRIVATE KEY-----|ghp_[A-Za-z0-9]{36}|github_pat_\w{35})/i.test(bytes.toString()))throw Error('Private data in '+file);
 entries[file]=bytes;
}
function include(dir,pattern){
 for(const f of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
  if(f.isFile()&&pattern.test(f.name))add(dir+'/'+f.name);
 }
}
for(const f of ['.gitignore','.gitattributes','YGOJSON-LICENSE.txt','desktop/release.pub','AGENTS.md',
 'scripts/packaging.cjs','docs/OPENING.md','scripts/delivery.cjs','scripts/simplysign.ps1','scripts/verify-signed-build.ps1',
 'scripts/verify-catalog.cjs','.github/workflows/windows.yml','.github/workflows/publish.yml','.github/dependabot.yml','docs/PULL_RATES.md',
 'scripts/sign.cjs','scripts/sign.ps1','scripts/records.cjs','scripts/packages.cjs','scripts/collect.cjs','scripts/graphics.cjs',
 'scripts/compile.cjs','scripts/check-prints.cjs','scripts/skill.cjs','scripts/authenticode.ps1','docs/CODE_SIGNING.md','docs/PERFORMANCE.md',
 'scripts/library.cjs','scripts/translations.cjs','scripts/publish-library.cjs','desktop/content.json',
 'scripts/release.cjs','scripts/smoke.cjs','scripts/media.cjs','scripts/Update.cs','README.md','CHANGELOG.md','RELEASE.md','LICENSE','THIRD_PARTY.txt',
 'main.js','preload.js','package.json','package-lock.json','assets/icon.png','assets/icon.ico','assets/brand/veylpack.svg',
 'frontend/package.json','frontend/package-lock.json','frontend/index.html','frontend/vite.config.mjs',
 'scripts/Storage.cs','scripts/build-desktop.cjs','scripts/source.cjs','scripts/windows.nsi',
 'desktop/cover-links.json','desktop/md-types.json','desktop/localization/terms.json','desktop/localization/manifest.json'])add(f);
include('docs',/^(banner|download)\.svg$|^(packs|gallery|deck)\.jpg$|^GUIDE\.md$/);
include('desktop',/\.(js|html|cjs)$/);
include('desktop/localization',/\.cjs$/);
include('frontend/src',/^(?!App\.css$).+\.(js|jsx|mjs|css)$/);
include('frontend/src/opening',/\.(js|jsx|mjs|json|css|vert|frag)$/);
include('frontend/src/foil',/\.(js|jsx|css|frag)$/);
include('frontend/src/i18n',/\.(js|jsx|json)$/);
include('frontend/src/banlist',/\.txt$/);
include('frontend/public/packs_settings',/^(format_pack_settings|product_pull_rates)\.txt$/);
include('tests',/^(banlist-dates|card-filters|core|identity|filters-v213|gallery-v226|gallery-v227|localization-v218|pack-collation|pack-rates|performance-v215|presentation|updates-v220|distribution|release|precompiled|experience|startup|opening)\.test\.cjs$/);
const output=zipSync(entries,{level:9,mtime:new Date(2026,0,1)});
const unpacked=unzipSync(output);
for(const [file,original] of Object.entries(entries)){
 if(!original.equals(unpacked[file]))throw Error('Archive mismatch: '+file);
}
const delivery=require('./delivery.cjs');
fs.mkdirSync(delivery,{recursive:true});
fs.writeFileSync(path.join(delivery,'Veylpack_Source.zip'),output);
console.log(Object.keys(entries).length+' checked source files, '+output.length+' bytes');
