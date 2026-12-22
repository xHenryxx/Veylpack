'use strict';
const {BrowserWindow,ipcMain,app}=require('electron');
const path=require('node:path');
module.exports=function open(language){
 const window=new BrowserWindow({width:560,height:260,frame:false,resizable:false,show:false,
  backgroundColor:'#17172a',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
   preload:path.join(__dirname,'startup-preload.js')}});
 let loaded=false,pending,closed=false,status={phase:'starting'};
 function emit(next){
  status=next;
  if(loaded&&!window.isDestroyed())window.webContents.send('startup-status',status);
 }
 function choose(){
  pending=Promise.withResolvers();
  return pending.promise;
 }
 function answer(event,action){
  if(window.isDestroyed()||event.sender!==window.webContents||!pending||
    !['retry','quit','offline'].includes(action))return;
  pending.resolve(action);pending=null;
 }
 ipcMain.on('startup-choice',answer);
 window.once('closed',()=>{
  ipcMain.removeListener('startup-choice',answer);
  pending?.resolve('quit');
  if(!closed)app.quit();
 });
 window.once('ready-to-show',()=>{if(!window.isDestroyed())window.show();});
 window.webContents.once('did-finish-load',()=>{loaded=true;emit(status);});
 window.loadFile(path.join(__dirname,'startup.html'),{query:{lang:language}}).catch(()=>{
  if(!window.isDestroyed())app.quit();
 });
 return {window,emit,choose,finish(){closed=true;if(!window.isDestroyed())window.destroy();}};
};
