require('sharp').concurrency(1);
const {parentPort}=require('node:worker_threads');const fs=require('node:fs/promises');const {renderFace}=require('./card-face-renderer.cjs');
parentPort.on('message',async job=>{try{const {image}=await renderFace({...job,sourceBytes:await fs.readFile(job.source)});await fs.writeFile(job.target+'.tmp',image);await fs.rename(job.target+'.tmp',job.target);parentPort.postMessage({id:job.id,bytes:image.length});}catch(error){parentPort.postMessage({id:job.id,error:error.message});}});
