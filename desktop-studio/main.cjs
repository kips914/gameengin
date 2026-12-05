'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, protocol, session} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const {resourcePath, within, TYPES} = require('./resource-policy.cjs');
const {MAX_SCENE_BYTES,readSceneFile,sameFile,assertNotRecoveryFile,assertNotSigningFile,assertNotBuildSettingsFile,SceneFiles} = require('./scene-files.cjs');
const {normalizeBuildEnv,readBuildSettings,saveBuildSettings} = require('./build-settings.cjs');
const {compileScene,publishArtifact,diagnoseBuild} = require('./build-runner.cjs');
const {RecoveryStore} = require('./recovery-store.cjs');

const EDITOR_URL = 'astraforge://studio/visual-editor/index.html';
const sceneFiles=new SceneFiles();
let mainWindow = null, saving = false, opening = false, building = false, diagnosing = false, settingTools = false, recoveryStore = null, recoveryBeginning = false, recoveryBusy = 0;
const settingsFile=()=>path.join(app.getPath('userData'),'build-tools.json');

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

// Only the top-level trusted editor can request native operations.
function requireEditor(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame || event.senderFrame.url !== EDITOR_URL) throw new Error('Недопустимый запрос');
}
async function openScene(event,currentToken) {
  requireEditor(event);
  if(currentToken!==null)sceneFiles.entry(currentToken);
  if(opening || saving || building)throw Error('Дождитесь завершения текущей операции');
  opening=true;
  try {
    const choice=await dialog.showOpenDialog(mainWindow,{title:'Открыть сцену AstraForge',properties:['openFile'],filters:[{name:'Проект AstraForge',extensions:['json']}]});
    if(choice.canceled || !choice.filePaths.length)return {cancelled:true};
    // Freeze the resolved target of a symlink for subsequent saves.
    const filename=await fs.realpath(choice.filePaths[0]);
    await assertNotRecoveryFile(filename,recoveryStore.filename);
    await assertNotSigningFile(filename,path.join(app.getPath('userData'),'astraforge-development.keystore'));
    await assertNotBuildSettingsFile(filename,settingsFile());
    const bytes=await readSceneFile(filename);
    const token=sceneFiles.remember(filename,bytes,currentToken);
    return {cancelled:false,name:path.basename(choice.filePaths[0]),bytes,token};
  } finally {opening=false;}
}

// The renderer never supplies filesystem paths: it receives opaque capabilities
// for files chosen in native dialogs. Existing files are checked before saving.
async function saveScene(event,text,token,saveAs,protectSource) {
  requireEditor(event);
  if(typeof text!=='string' || Buffer.byteLength(text,'utf8')>MAX_SCENE_BYTES)throw Error('Проект превышает 16 МиБ');
  if(token!==null && typeof token!=='string')throw Error('Некорректная ссылка на файл');
  if(typeof saveAs!=='boolean' || typeof protectSource!=='boolean')throw Error('Некорректный запрос сохранения');
  if(saving || opening || building)throw Error('Дождитесь завершения текущей операции');
  saving=true;
  try {
    const entry=token===null?null:sceneFiles.entry(token);
    let output=null;
    if(saveAs || !entry || protectSource) {
      const choice=await dialog.showSaveDialog(mainWindow,{title:'Сохранить сцену AstraForge',defaultPath:entry?path.basename(entry.filename):'astraforge-scene.json',filters:[{name:'Проект AstraForge',extensions:['json']}]});
      if(choice.canceled || !choice.filePath)return {cancelled:true};
      output=choice.filePath;
    }
    const destination=output===null?entry.filename:output;
    await assertNotRecoveryFile(destination,recoveryStore.filename);
    await assertNotSigningFile(destination,path.join(app.getPath('userData'),'astraforge-development.keystore'));
    await assertNotBuildSettingsFile(destination,settingsFile());
    return {cancelled:false,token:await sceneFiles.save(output,text,token,protectSource)};
  } finally {saving=false;}
}

async function beginRecovery(event) {
  requireEditor(event);
  if(recoveryBeginning)throw Error('Диалог восстановления уже открыт');
  recoveryBeginning=true;
  try {
    // A reload or a reopened macOS window starts a new recovery decision,
    // but waits for all operations from the previous window to finish.
    if(recoveryStore.state!=='new') {await recoveryStore.queue;recoveryStore=new RecoveryStore(recoveryStore.filename);}
    let bytes;
    try {bytes=await recoveryStore.inspect();}
    catch(error) {return {state:'blocked',message:'Не удалось прочитать резервную копию; автокопирование отключено: '+error.message};}
    if(!bytes)return {state:'active'};
    try {
      const choice=await dialog.showMessageBox(mainWindow,{type:'question',buttons:['Восстановить копию','Отложить'],defaultId:1,cancelId:1,
        title:'Восстановление сцены',message:'Найдена резервная копия сцены.',
        detail:'Копия может быть устаревшей и не содержит неприменённые текстовые черновики. Восстановленная сцена открывается отдельно от исходного файла. При выборе «Отложить» копия сохраняется, а автокопирование в этом сеансе отключается.'});
      if(choice.response!==0) {await recoveryStore.decide(false);return {state:'blocked',message:'Резервная копия сохранена; автокопирование отключено на этот сеанс.'};}
      return {state:'offered',bytes};
    } catch(error) {await recoveryStore.decide(false);throw error;}
  } finally {recoveryBeginning=false;}
}
async function recoveryOperation(event,operation) {
  requireEditor(event);recoveryBusy++;
  try {return await operation();} finally {recoveryBusy--;}
}
async function getToolSettings(event) {
  requireEditor(event);
  if(settingTools)throw Error('Настройки инструментов сохраняются');
  return readBuildSettings(settingsFile());
}
async function updateToolSettings(event,input) {
  requireEditor(event);
  if(building || diagnosing || settingTools)throw Error('Дождитесь завершения сборки или диагностики');
  const env=normalizeBuildEnv(input);
  settingTools=true;
  try {
    const choice=await dialog.showMessageBox(mainWindow,{type:'warning',buttons:['Отмена','Сохранить'],defaultId:0,cancelId:0,
      title:'Настройки сборочных инструментов',message:'Указанные программы будут запускаться при сборке.',
      detail:'Выбирайте только доверенные инструменты. Пути сохраняются локально и применяются к сборке и диагностике. Пароли и секреты вводить нельзя.'});
    if(choice.response!==1)return {cancelled:true};
    return {cancelled:false,env:await saveBuildSettings(settingsFile(),env)};
  } finally {settingTools=false;}
}
async function diagnoseSceneBuild(event,target) {
  requireEditor(event);
  if(target!=='exe' && target!=='apk')throw Error('Неизвестная цель диагностики');
  if(building || diagnosing || settingTools)throw Error('Дождитесь завершения сборки, диагностики или сохранения настроек');
  diagnosing=true;
  try {return await diagnoseBuild({root:assetRoot(),target,settings:await readBuildSettings(settingsFile())});} finally {diagnosing=false;}
}
async function buildScene(event,text,target) {
  requireEditor(event);
  if(typeof text!=='string' || Buffer.byteLength(text,'utf8')>MAX_SCENE_BYTES)throw Error('Некорректная сцена или размер превышает 16 МиБ');
  if(target!=='exe' && target!=='apk')throw Error('Неизвестная цель сборки');
  if(building || diagnosing || settingTools || opening || saving)throw Error('Дождитесь завершения текущей операции');
  building=true;
  let result=null;
  try {
    const settings=await readBuildSettings(settingsFile());
    let data;
    try {data=JSON.parse(text);} catch {throw Error('Некорректный JSON сцены');}
    const scripted=Array.isArray(data?.objects) && data.objects.some(object=>Array.isArray(object?.components) && object.components.some(component=>component?.type==='Script'));
    if(scripted) {
      const warning=await dialog.showMessageBox(mainWindow,{type:'warning',buttons:['Отмена','Собрать доверенный код'],defaultId:0,cancelId:0,
        title:'Скрипты в сцене',message:'JavaScript сцены не изолирован от системы.',detail:'Собирайте и запускайте только доверенный код. QuickJS не является защитной песочницей.'});
      if(warning.response!==1)return {cancelled:true};
    }
    const choice=await dialog.showSaveDialog(mainWindow,{title:'Экспорт сцены '+target.toUpperCase(),defaultPath:'AstraForge-Scene.'+target,filters:[{name:target.toUpperCase(),extensions:[target]}]});
    if(choice.canceled || !choice.filePath)return {cancelled:true};
    let output=path.resolve(choice.filePath);
    if(path.extname(output).toLowerCase()!=='.'+target)throw Error('Выберите файл с расширением .'+target);
    // Resolve selected symlinks once. Never replace a previously opened scene
    // or the persistent development signing key, including hard-link aliases.
    try {output=await fs.realpath(output);} catch(error) {if(error.code!=='ENOENT')throw error;}
    const keyPath=path.join(app.getPath('userData'),'astraforge-development.keystore');
    for(const entry of sceneFiles.entries.values())if(await sameFile(entry.filename,output))throw Error('Нельзя перезаписать файл открытой сцены');
    if(await sameFile(keyPath,output))throw Error('Нельзя перезаписать ключ подписи');
    await assertNotRecoveryFile(output,recoveryStore.filename);
    await assertNotBuildSettingsFile(output,settingsFile());
    result=await compileScene({root:assetRoot(),text,target,scripted,keyPath,settings});
    // Recheck before publishing; this is not a defense against hostile races.
    for(const entry of sceneFiles.entries.values())if(await sameFile(entry.filename,output))throw Error('Нельзя перезаписать файл открытой сцены');
    if(await sameFile(keyPath,output))throw Error('Нельзя перезаписать ключ подписи');
    await assertNotRecoveryFile(output,recoveryStore.filename);
    await assertNotBuildSettingsFile(output,settingsFile());
    await publishArtifact(result.artifact,output);
    return {cancelled:false,name:path.basename(output),log:result.log};
  } finally {
    if(result)await fs.rm(result.directory,{recursive:true,force:true}).catch(()=>{});
    building=false;
  }
}

function installMenu(win) {
  const click = id => () => {if (!win.isDestroyed()) void win.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(id)})?.click()`);};
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Файл',submenu:[
      {label:'Новая сцена',click:click('new')},
      {label:'Открыть сцену…',accelerator:'CmdOrCtrl+O',click:click('open')},
      {label:'Сохранить сцену',accelerator:'CmdOrCtrl+S',click:click('save')},
      {label:'Сохранить сцену как…',accelerator:'CmdOrCtrl+Shift+S',click:click('saveAs')},
      {type:'separator'}, {label:'Выход',click:()=>win.close()}
    ]},
    {label:'Правка',submenu:[{label:'Отменить',click:click('undo')},{label:'Повторить',click:click('redo')}]},
    {label:'Вид',submenu:[{label:'Журнал редактора',click:click('toggleConsole')}]},
    {label:'Игра',submenu:[{label:'Играть',click:click('play')},{label:'Пауза / продолжить',click:click('pause')},{label:'Шаг 1/60 с',click:click('stepFrame')},{label:'Стоп',click:click('stop')}]}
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
    if(saving || opening || building || diagnosing || settingTools || recoveryBeginning || recoveryBusy) {event.preventDefault();return;}
    const choice=dialog.showMessageBoxSync(win,{type:'warning',buttons:['Отмена','Закрыть'],defaultId:0,cancelId:0,
      title:'Закрыть AstraForge Studio?',message:'Несохранённые изменения будут потеряны.',detail:'Сначала сохраните сцену через «Файл → Сохранить сцену как…».'});
    if(choice!==1)event.preventDefault();
  });
  win.on('closed',()=>{if(mainWindow===win)mainWindow=null;});
  win.once('ready-to-show',()=>win.show());
  win.loadURL(EDITOR_URL).catch(error=>{dialog.showErrorBox('Не удалось открыть редактор',String(error));win.show();});
}

const hasInstanceLock=app.requestSingleInstanceLock();
if(!hasInstanceLock) app.quit();
else {
app.on('second-instance',()=>{if(mainWindow && !mainWindow.isDestroyed()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.focus();}});
app.whenReady().then(async()=>{
  await fs.mkdir(app.getPath('userData'),{recursive:true});
  recoveryStore=new RecoveryStore(path.join(app.getPath('userData'),'scene-recovery.json'));
  protocol.handle('astraforge',serveResource);
  ipcMain.handle('scene:open',openScene);
  ipcMain.handle('scene:save',saveScene);
  ipcMain.handle('scene:build',buildScene);
  ipcMain.handle('scene:diagnose-build',diagnoseSceneBuild);
  ipcMain.handle('tools:get-settings',getToolSettings);
  ipcMain.handle('tools:save-settings',updateToolSettings);
  ipcMain.handle('recovery:begin',beginRecovery);
  ipcMain.handle('recovery:decide',(event,restore)=>recoveryOperation(event,()=>recoveryStore.decide(restore)));
  ipcMain.handle('recovery:write',(event,text)=>recoveryOperation(event,()=>recoveryStore.write(text)));
  ipcMain.handle('recovery:clear',event=>recoveryOperation(event,()=>recoveryStore.clear()));
  // Browser-originated backups and reports also require a user-selected path.
  session.defaultSession.on('will-download',(event,item,webContents)=>{
    if (!mainWindow || webContents!==mainWindow.webContents || webContents.getURL()!==EDITOR_URL) {event.preventDefault();return;}
    item.pause();
    const safe=path.basename(item.getFilename()).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140) || 'astraforge-download.json';
    dialog.showSaveDialog(mainWindow,{title:'Сохранить файл',defaultPath:path.join(app.getPath('downloads'),safe)}).then(async choice=>{
      if(choice.canceled || !choice.filePath) {item.cancel();return;}
      await assertNotRecoveryFile(choice.filePath,recoveryStore.filename);
      await assertNotBuildSettingsFile(choice.filePath,settingsFile());
      if(await sameFile(choice.filePath,path.join(app.getPath('userData'),'astraforge-development.keystore')))throw Error('Нельзя перезаписать ключ подписи');
      for(const entry of sceneFiles.entries.values())if(await sameFile(entry.filename,choice.filePath))throw Error('Нельзя перезаписать файл открытой сцены');
      item.setSavePath(choice.filePath);item.resume();
    }).catch(error=>{try {item.cancel();} catch (_) {} dialog.showErrorBox('Не удалось сохранить файл',String(error.message || error));});
  });
  createWindow();
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
}).catch(error=>{dialog.showErrorBox('Ошибка запуска AstraForge Studio',String(error));app.quit();});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
}
