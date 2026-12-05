'use strict';
// Exercises actual main-process IPC handlers with mocked Electron. This is not
// a substitute for a real Electron/Windows session or native file dialogs.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const Module=require('node:module');
(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'astra-main-ipc-'));
  const handlers=new Map(),events=new Map(),windows=[];let saveChoice=null,openChoice=null,downloadHandler=null,errorBox=null,resolveReady,messageResponse=1,waitMessage=null;
  const ready=new Promise(resolve=>{resolveReady=resolve;});
  const app={requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),getPath:()=>temp,isPackaged:false,
    on:(name,fn)=>events.set(name,fn),quit:()=>{}};
  class BrowserWindow {
    constructor(){
      const frame={url:'astraforge://studio/visual-editor/index.html'};
      this.webContents={mainFrame:frame,getURL:()=>frame.url,session:{setPermissionRequestHandler(){}},setWindowOpenHandler(){},on(){},executeJavaScript:async()=>{}};
      windows.push(this);
    }
    on(){} once(){} loadURL(){return Promise.resolve();} show(){} close(){} isDestroyed(){return false;} isMinimized(){return false;} focus(){} restore(){}
    static getAllWindows(){return windows;}
  }
  const dialog={showOpenDialog:async()=>openChoice,showSaveDialog:async()=>saveChoice,
    showMessageBox:async()=>waitMessage?waitMessage:({response:messageResponse}),showMessageBoxSync:()=>0,showErrorBox:(...args)=>{errorBox=args;}};
  const electron={app,BrowserWindow,dialog,ipcMain:{handle:(name,fn)=>{handlers.set(name,fn);if(name==='recovery:clear')resolveReady();}},
    protocol:{registerSchemesAsPrivileged(){},handle(){}},Menu:{setApplicationMenu(){},buildFromTemplate:x=>x},
    session:{defaultSession:{on:(name,fn)=>{if(name==='will-download')downloadHandler=fn;}}}};
  const load=Module._load;Module._load=function(request,...rest){if(request==='electron')return electron;return load.call(this,request,...rest);};
  try {
    require('../desktop-studio/main.cjs');
    let timer;
    try {await Promise.race([ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('main IPC startup timed out')),10000);})]);} finally {clearTimeout(timer);}
    const win=windows[0],event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
    const invoke=(name,...args)=>handlers.get(name)(event,...args);
    assert.deepEqual(await invoke('tools:get-settings'),{});
    await assert.rejects(invoke('tools:save-settings',{PATH:'/unsafe'}),/Недопустимая/);
    messageResponse=0;assert.equal((await invoke('tools:save-settings',{ANDROID_NDK_HOME:'/opt/ndk'})).cancelled,true);
    assert.deepEqual(await invoke('tools:get-settings'),{});
    let resolveMessage;waitMessage=new Promise(resolve=>{resolveMessage=resolve;});
    const pending=invoke('tools:save-settings',{ANDROID_NDK_HOME:'/waiting'});
    await assert.rejects(invoke('tools:get-settings'),/сохраняются/);
    await assert.rejects(invoke('scene:diagnose-build','exe'),/Дождитесь/);
    await assert.rejects(invoke('scene:build','{}','exe'),/Дождитесь/);
    await assert.rejects(invoke('tools:save-settings',{}),/Дождитесь/);
    resolveMessage({response:0});assert.equal((await pending).cancelled,true);waitMessage=null;
    messageResponse=1;assert.equal((await invoke('tools:save-settings',{ANDROID_NDK_HOME:'/opt/ndk'})).cancelled,false);
    assert.deepEqual(await invoke('tools:get-settings'),{ANDROID_NDK_HOME:'/opt/ndk'});
    const settings=path.join(temp,'build-tools.json');
    const settingsHard=path.join(temp,'settings-hard.json'),settingsSym=path.join(temp,'settings-sym.json');
    await fs.link(settings,settingsHard);await fs.symlink(settings,settingsSym);
    for(const filename of [settings,settingsHard,settingsSym]) {
      openChoice={canceled:false,filePaths:[filename]};await assert.rejects(invoke('scene:open',null),/настройки инструментов/);
      saveChoice={canceled:false,filePath:filename};await assert.rejects(invoke('scene:save','scene',null,true,false),/настройки инструментов/);
    }
    assert.equal((await invoke('recovery:begin')).state,'active');
    await invoke('recovery:write','recovery data');
    const recovery=path.join(temp,'scene-recovery.json'),hard=path.join(temp,'recovery-hard.json'),sym=path.join(temp,'recovery-sym.json');
    await fs.link(recovery,hard);await fs.symlink(recovery,sym);
    for(const filename of [recovery,hard,sym]) {
      openChoice={canceled:false,filePaths:[filename]};await assert.rejects(invoke('scene:open',null),/резервной копии/);
      saveChoice={canceled:false,filePath:filename};await assert.rejects(invoke('scene:save','scene',null,true,false),/резервной копии/);
    }
    const key=path.join(temp,'astraforge-development.keystore'),keyAlias=path.join(temp,'alias.json');
    await fs.writeFile(key,'test signing key');await fs.link(key,keyAlias);
    for(const filename of [key,keyAlias]) {
      openChoice={canceled:false,filePaths:[filename]};await assert.rejects(invoke('scene:open',null),/ключ подписи/);
      saveChoice={canceled:false,filePath:filename};await assert.rejects(invoke('scene:save','scene',null,true,false),/ключ подписи/);
    }
    assert.equal(await fs.readFile(key,'utf8'),'test signing key');
    const scene=path.join(temp,'scene.json');saveChoice={canceled:false,filePath:scene};
    const saved=await invoke('scene:save','author scene',null,true,false);assert.equal(saved.cancelled,false);
    openChoice={canceled:false,filePaths:[scene]};const opened=await invoke('scene:open',saved.token);assert.equal(Buffer.from(opened.bytes).toString(),'author scene');
    const download=async filename=>{
      saveChoice={canceled:false,filePath:filename};errorBox=null;let resolve;
      const ended=new Promise(r=>{resolve=r;});
      const item={pause(){},getFilename:()=> 'report.json',cancel:()=>resolve('cancelled'),setSavePath:()=>resolve('written'),resume(){}};
      downloadHandler({},item,win.webContents);const result=await ended;await new Promise(r=>setImmediate(r));return result;
    };
    assert.equal(await download(scene),'cancelled');assert.match(errorBox[1],/открытой сцены/);
    assert.equal(await download(hard),'cancelled');assert.match(errorBox[1],/резервной копии/);
    assert.equal(await download(keyAlias),'cancelled');assert.match(errorBox[1],/ключ подписи/);
    assert.equal(await download(settings),'cancelled');assert.match(errorBox[1],/настройки инструментов/);
    await invoke('recovery:clear');assert.equal(await fs.readFile(scene,'utf8'),'author scene');
    await assert.rejects(handlers.get('scene:open')({sender:{},senderFrame:{}},null),/Недопустимый запрос/);
  } finally {Module._load=load;await fs.rm(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
