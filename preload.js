const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  foilAtlas:()=>ipcRenderer.invoke('foil-atlas'),
  foilSource:url=>ipcRenderer.invoke('foil-source',url),
  localizedImage:request=>ipcRenderer.invoke('localized-image',request),
  onLocalizedImage:callback=>{const handler=(_e,status)=>callback(status);ipcRenderer.on('localized-image-ready',handler);return()=>ipcRenderer.removeListener('localized-image-ready',handler);},
  languageStatus:()=>ipcRenderer.invoke('language-status'),
  languageData:()=>ipcRenderer.invoke('language-data'),
  languageActivate:code=>ipcRenderer.invoke('language-activate',code),
  languageInstall:code=>ipcRenderer.invoke('language-install',code),
  languageRemove:code=>ipcRenderer.invoke('language-remove',code),
  languageCancel:code=>ipcRenderer.invoke('language-cancel',code),
  onLanguageStatus:callback=>{const handler=(_e,status)=>callback(status);ipcRenderer.on('language-status',handler);return()=>ipcRenderer.removeListener('language-status',handler);},
  onAppUpdate:callback=>{
    const handler=(_event,data)=>callback(data);
    ipcRenderer.on('app-update',handler);
    return ()=>ipcRenderer.removeListener('app-update',handler);
  },
  startup: ipcRenderer.sendSync('startup-options'),
  operationMode: value=>ipcRenderer.invoke('operation-mode',value),
  support: ()=>ipcRenderer.invoke('support'),
  onEditionsChanged: callback=>{
    const handler=()=>callback();
    ipcRenderer.on('editions-changed',handler);
    return ()=>ipcRenderer.removeListener('editions-changed',handler);
  },
  interfaceReady: () => ipcRenderer.send('interface-ready'),
  supplementHistorical: data=>ipcRenderer.invoke('supplement-historical',data),
  openDeckFolder: folder=>ipcRenderer.invoke('open-deck-folder',folder),
  readSession: () => ipcRenderer.invoke('read-session'),
  saveSession: (state) => ipcRenderer.invoke('save-session', state),
  finishClose: () => ipcRenderer.invoke('finish-close'),
  onPrepareClose: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('prepare-close', listener);
    return () => ipcRenderer.removeListener('prepare-close', listener);
  },
  updateYgoOfflineData: () => ipcRenderer.invoke('update-ygo-offline-data'),
  getLibraryStats: () => ipcRenderer.invoke('library-stats'),
  getCacheStatus: () => ipcRenderer.invoke('cache-status'),
  onCacheStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('cache-status', listener);
    return () => ipcRenderer.removeListener('cache-status', listener);
  },
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  productImages: () => ipcRenderer.invoke('product-images'),
  saveDeckFile: (data) => ipcRenderer.invoke('save-deck-file', data),
  getPlatform: () => ipcRenderer.invoke('get-platform'),
  readPackSettingFile: (filename) => ipcRenderer.invoke('read-pack-setting-file', filename),
  readYgoOfflineData: () => ipcRenderer.invoke('read-ygo-offline-data'),
  getYgoDataUrl: (type, filename) => ipcRenderer.invoke('get-ygo-data-url', type, filename),
  openYgoDataFolder: () => ipcRenderer.invoke('open-ygo-data-folder'),
  updateDynamicBanlists: () => ipcRenderer.invoke('update-dynamic-banlists'),
});
