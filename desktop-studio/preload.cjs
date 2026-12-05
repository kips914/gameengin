'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('astraStudio',Object.freeze({
  desktop:true,
  saveScene:text=>ipcRenderer.invoke('scene:save',text)
}));
