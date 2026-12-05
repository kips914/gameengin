'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, protocol, session} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const {resourcePath, within, TYPES} = require('./resource-policy.cjs');
const {saveSceneFile} = require('./scene-save.cjs');

const EDITOR_URL = 'astraforge://studio/visual-editor/index.html';
const MAX_SCENE_BYTES = 16 * 1024 * 1024;
let mainWindow = null, saving = false;

// A standard, secure origin is required for ES modules, WebGL and browser APIs.
protocol.registerSchemesAsPrivileged([{scheme:'astraforge', privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);

function assetRoot() {
  return app.isPackaged ? path.join(process.resourcesPath,'studio-data') : path.resolve(__dirname,'..');
}

async function serveResource(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed',{status:405});
  const relative=resourcePath(request.url);
  if (!relative) return new Response('Not found',{status:404});
  try {
    const root=await fs.realpath(assetRoot());
    const file=await fs.realpath(path.join(root,...relative.split('/')));
    if (!within(root,file)) return new Response('Not found',{status:404});
    // Also confine symlink targets to their specific allowed subdirectory.
    const prefix=relative.startsWith('visual-editor/') ? 'visual-editor' : 'engine/web';
    const allowed=await fs.realpath(path.join(root,...prefix.split('/')));
    if (!within(allowed,file)) return new Response('Not found',{status:404});
    const data=await fs.readFile(file);
    return new Response(request.method === 'HEAD' ? null : data,{status:200,headers:{
      'Content-Type':TYPES[path.extname(file).toLowerCase()],
      'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    }});
  } catch { return new Response('Not found',{status:404}); }
}

// The renderer chooses no paths: the native dialog is the only path authority.
// Replacing an existing scene is done only after the complete copy is written.
async function saveScene(event, text) {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame || event.senderFrame.url !== EDITOR_URL) throw new Error('Недопустимый запрос');
  if (typeof text !== 'string' || Buffer.byteLength(text,'utf8') > MAX_SCENE_BYTES) throw new Error('Проект превышает 16 МиБ');
  if (saving) throw new Error('Дождитесь завершения предыдущего сохранения');
  saving=true;
  try {
    const choice=await dialog.showSaveDialog(mainWindow,{title:'Сохранить сцену AstraForge',defaultPath:'astraforge-scene.json',filters:[{name:'Проект AstraForge',extensions:['json']}]});
    if (choice.canceled || !choice.filePath) return {cancelled:true};
    await saveSceneFile(choice.filePath,text);
    return {cancelled:false};
  } finally {saving=false;}
}

function installMenu(win) {
  const click = id => () => {if (!win.isDestroyed()) void win.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(id)})?.click()`);};
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Файл',submenu:[
      {label:'Новая сцена',click:click('new')},
      {label:'Открыть сцену…',accelerator:'CmdOrCtrl+O',click:click('open')},
      {label:'Сохранить сцену как…',accelerator:'CmdOrCtrl+S',click:click('save')},
      {type:'separator'}, {label:'Выход',click:()=>win.close()}
    ]},
    {label:'Правка',submenu:[{label:'Отменить',click:click('undo')},{label:'Повторить',click:click('redo')}]},
    {label:'Игра',submenu:[{label:'Играть',click:click('play')},{label:'Стоп',click:click('stop')}]}
  ]));
}

function createWindow() {
  const win = new BrowserWindow({title:'AstraForge Studio 4.0.0 Dev',width:1440,height:900,minWidth:800,minHeight:600,
    backgroundColor:'#0a101b',show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  mainWindow=win;
  installMenu(win);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(event,url)=>{if(url!==EDITOR_URL)event.preventDefault();});
  win.webContents.session.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  win.on('close',event=>{
    if(saving) {event.preventDefault();return;}
    const choice=dialog.showMessageBoxSync(win,{type:'warning',buttons:['Отмена','Закрыть'],defaultId:0,cancelId:0,
      title:'Закрыть AstraForge Studio?',message:'Несохранённые изменения будут потеряны.',detail:'Сначала сохраните сцену через «Файл → Сохранить сцену как…».'});
    if(choice!==1)event.preventDefault();
  });
  win.on('closed',()=>{if(mainWindow===win)mainWindow=null;});
  win.once('ready-to-show',()=>win.show());
  win.loadURL(EDITOR_URL).catch(error=>{dialog.showErrorBox('Не удалось открыть редактор',String(error));win.show();});
}

app.whenReady().then(()=>{
  protocol.handle('astraforge',serveResource);
  ipcMain.handle('scene:save',saveScene);
  // Browser-originated backups and reports also require a user-selected path.
  session.defaultSession.on('will-download',(event,item,webContents)=>{
    if (!mainWindow || webContents!==mainWindow.webContents || webContents.getURL()!==EDITOR_URL) {event.preventDefault();return;}
    item.pause();
    const safe=path.basename(item.getFilename()).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140) || 'astraforge-download.json';
    dialog.showSaveDialog(mainWindow,{title:'Сохранить файл',defaultPath:path.join(app.getPath('downloads'),safe)}).then(choice=>{
      if(choice.canceled || !choice.filePath) {item.cancel();return;}
      item.setSavePath(choice.filePath);item.resume();
    }).catch(()=>{try {item.cancel();} catch (_) {}});
  });
  createWindow();
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
}).catch(error=>{dialog.showErrorBox('Ошибка запуска AstraForge Studio',String(error));app.quit();});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
