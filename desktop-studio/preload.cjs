'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('astraStudio',Object.freeze({
  desktop:true,
  openScene:token=>ipcRenderer.invoke('scene:open',token),
  saveScene:(text,token,saveAs,protectSource)=>ipcRenderer.invoke('scene:save',text,token,saveAs,protectSource),
  buildScene:(text,target)=>ipcRenderer.invoke('scene:build',text,target),
  diagnoseBuild:target=>ipcRenderer.invoke('scene:diagnose-build',target),
  getToolSettings:()=>ipcRenderer.invoke('tools:get-settings'),
  saveToolSettings:env=>ipcRenderer.invoke('tools:save-settings',env),
  beginRecovery:()=>ipcRenderer.invoke('recovery:begin'),
  decideRecovery:restore=>ipcRenderer.invoke('recovery:decide',restore),
  writeRecovery:text=>ipcRenderer.invoke('recovery:write',text),
  clearRecovery:()=>ipcRenderer.invoke('recovery:clear')
}));
