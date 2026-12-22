const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('startup',{
 onStatus(fn){ipcRenderer.on('startup-status',(_event,status)=>fn(status));},
 choose(action){ipcRenderer.send('startup-choice',action);}
});
