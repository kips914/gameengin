'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));const builds=[];
  await page.route('**/api/editor-build**',async route=>{
    if(route.request().method()==='GET')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({token:'test',apkNativeCore:true})});
    builds.push({url:route.request().url(),scene:route.request().postDataJSON()});return route.fulfill({status:200,body:'test build'});
  });
  await page.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.locator('.camera-settings summary').click();
  await page.waitForFunction(()=>document.querySelector('#cameraTarget').textContent.includes('0.00, -0.05, 0.00'));
  const editorView=await page.locator('#cameraTarget').textContent();
  await page.locator('#add').click();await page.locator('#addCamera').click();
  assert.equal(await page.locator('#addCamera').isDisabled(),true);
  assert.match(await page.locator('#hierarchy button').last().textContent(),/Камера/);
  await page.locator('#gameCameraFov').fill('65');await page.locator('#gameCameraFov').blur();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const bytes=fs.readFileSync(await download.path()),scene=JSON.parse(bytes);
  assert.equal(scene.version,7);assert.equal(scene.objects.find(o=>o.components.some(c=>c.type==='Camera')).components[0].fov,65);
  await page.waitForFunction(()=>!document.querySelector('#buildExe').disabled);
  await Promise.all([page.waitForEvent('download'),page.locator('#buildExe').click()]);
  await page.waitForFunction(()=>!document.querySelector('#buildApk').disabled);
  await Promise.all([page.waitForEvent('download'),page.locator('#buildApk').click()]);
  assert.equal(builds.length,2);assert.match(builds[0].url,/\/exe$/);assert.match(builds[1].url,/\/apk$/);
  for(const build of builds)assert.equal(build.scene.objects.find(o=>o.components.some(c=>c.type==='Camera')).components[0].fov,65);
  await page.locator('#play').click();assert.equal(await page.locator('#modeLabel').textContent(),'ИГРА');
  assert.match(await page.locator('#status').textContent(),/используется игровая камера/);
  await page.waitForFunction(value=>document.querySelector('#cameraTarget').textContent!==value,editorView,{timeout:15000});
  assert.equal(await page.locator('#cameraFov').isDisabled(),true);
  await page.locator('#stop').click();await page.waitForFunction(value=>document.querySelector('#cameraTarget').textContent===value,editorView,{timeout:15000});
  await page.locator('#file').setInputFiles({name:'camera.json',mimeType:'application/json',buffer:bytes});
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Проект загружен');
  assert.equal(await page.locator('#addCamera').isDisabled(),true);
  await page.locator('#hierarchy button').last().click();assert.equal(await page.locator('#gameCameraFov').inputValue(),'65');
  // Camera follows an animated ancestor in the Web preview; native remains static.
  const parent=scene.objects[0],cam=scene.objects.find(o=>o.components.some(c=>c.type==='Camera'));
  parent.components=[{type:'TransformAnimation',duration:2,loop:false,keys:[
    {time:0,position:[2,0,0],rotation:[0,0,0],scale:[1,1,1]},
    {time:2,position:[122,0,0],rotation:[0,0,0],scale:[1,1,1]}]}];cam.parentId=parent.id;
  await page.locator('#file').setInputFiles({name:'animated-camera.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(scene))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Проект загружен');
  let warning='';page.once('dialog',dialog=>{warning=dialog.message();return dialog.dismiss();});
  await page.locator('#buildExe').click();assert.match(warning,/камера пока неподвижна/);assert.equal(builds.length,2);
  page.once('dialog',dialog=>dialog.accept());
  await Promise.all([page.waitForEvent('download'),page.locator('#buildExe').click()]);assert.equal(builds.length,3);
  await page.locator('#play').click();await page.locator('#pause').click();
  await page.waitForTimeout(1200);
  const readTarget=()=>page.locator('#cameraTarget').textContent();
  const beforeStep=Number((await readTarget()).match(/XYZ: ([^,]+)/)[1]);
  await page.locator('#stepFrame').click();
  await page.waitForFunction(x=>Number(document.querySelector('#cameraTarget').textContent.match(/XYZ: ([^,]+)/)?.[1])>x+0.8,beforeStep,{timeout:10000});
  await page.locator('#stop').click();await page.waitForFunction(value=>document.querySelector('#cameraTarget').textContent===value,editorView,{timeout:15000});
  const [savedAfter]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  assert.deepEqual(JSON.parse(fs.readFileSync(await savedAfter.path(),'utf8')),scene,'play/stop must not change the authored hierarchy or animation');
  assert.deepEqual(errors,[]);await page.close();
  const desktop=await browser.newPage({viewport:{width:1280,height:800}}),desktopErrors=[];
  desktop.on('pageerror',error=>desktopErrors.push(error.message));
  await desktop.addInitScript(()=>{
    window.builds=[];
    window.astraStudio={desktop:true,beginRecovery:async()=>({state:'active'}),writeRecovery:async()=>{},clearRecovery:async()=>{},
      buildScene:async(text,target)=>{window.builds.push({scene:JSON.parse(text),target});return {cancelled:false,name:'Scene.'+target};}};
  });
  await desktop.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await desktop.locator('#addCamera').click();
  for(const target of ['exe','apk']) {
    await desktop.locator(target==='exe'?'#buildExe':'#buildApk').click();
    await desktop.waitForFunction(t=>window.builds.some(b=>b.target===t),target);
  }
  const desktopBuilds=await desktop.evaluate(()=>window.builds);
  assert.equal(desktopBuilds.length,2);for(const build of desktopBuilds)assert.ok(build.scene.objects.some(o=>o.components.some(c=>c.type==='Camera')));
  await desktop.locator('#add').click();await desktop.locator('#animToggle').click();
  await desktop.locator('#hierarchy button').first().click();
  const parentValue=await desktop.locator('#parent option').nth(1).getAttribute('value');
  await desktop.locator('#parent').selectOption(parentValue);
  let desktopWarning='';desktop.once('dialog',dialog=>{desktopWarning=dialog.message();return dialog.dismiss();});
  await desktop.locator('#buildApk').click();assert.match(desktopWarning,/камера пока неподвижна/);
  assert.equal(await desktop.evaluate(()=>window.builds.length),2);
  desktop.once('dialog',dialog=>dialog.accept());await desktop.locator('#buildApk').click();
  assert.equal(await desktop.evaluate(()=>window.builds.length),3);
  assert.deepEqual(desktopErrors,[]);await desktop.close();
  console.log('Game camera play/stop, roundtrip and browser/desktop build dispatch OK');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
