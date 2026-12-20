const fs=require('node:fs'),crypto=require('node:crypto');
const file=process.argv[2],data=fs.readFileSync(file);
const manifest=JSON.parse(data);
if(manifest.application!=='Veylpack'||manifest.schema!==1||!['release','offline'].includes(manifest.channel))throw Error('Unexpected manifest');
const key=crypto.createPrivateKey({key:Buffer.from(fs.readFileSync(0,'utf8').trim(),'base64'),type:'pkcs8',format:'der'});
const sig=crypto.sign(null,data,key);
if(!crypto.verify(null,data,fs.readFileSync('desktop/release.pub'),sig))throw Error('Key mismatch');
fs.writeFileSync(file+'.sig',sig.toString('base64'));
