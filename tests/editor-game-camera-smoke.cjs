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
  assert.deepEqual(desktopErrors,[]);await desktop.close();
  console.log('Game camera play/stop, roundtrip and browser/desktop build dispatch OK');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
