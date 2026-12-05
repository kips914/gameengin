// Optional integration with Chromium and a running static server.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true});page.setDefaultNavigationTimeout(90000);
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/editor-build**',async route=>{
    if(route.request().method()==='GET')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({token:'test-token',apkNativeCore:true})});
    requests.push({headers:route.request().headers(),scene:route.request().postDataJSON(),url:route.request().url()});
    await route.fulfill({status:200,contentType:'application/octet-stream',body:'fake-apk'});
  });
  await page.goto((process.env.SCRIPT_UI_URL||'http://127.0.0.1:8001')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#stats')?.textContent.includes('JS heap:'),null,{timeout:60000});
  await page.locator('#add').click();assert.match(await page.locator('#hierarchy small').first().textContent(),/#1/);await page.locator('#scriptToggle').click();
  assert.match(await page.locator('#scriptSource').inputValue(),/self\.rotation/);
  assert.match(await page.locator('#scriptSource').inputValue(),/self\.scale/);
  const source='globalThis.__executed = true; function update(dt,self){self.x += dt; self.rotation.z += dt; self.scale.x = 1;}';
  await page.locator('#scriptSource').fill(source);await page.locator('#scriptApply').click();
  page.once('dialog',dialog=>dialog.dismiss());await page.locator('#play').click();assert.match(await page.locator('#status').textContent(),/Запуск отменён/);
  assert.equal(await page.locator('#modeLabel').textContent(),'РЕДАКТОР');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#play').click();
  assert.equal(await page.locator('#modeLabel').textContent(),'ИГРА');assert.equal(await page.locator('#playWarning').isVisible(),true);
  assert.equal(await page.evaluate(()=>globalThis.__executed),undefined);
  await page.locator('#stop').click();assert.equal(await page.locator('#playWarning').isHidden(),true);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const scene=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.equal(scene.version,6);assert.equal(scene.objects[0].components[0].source,source);
  await page.locator('#file').setInputFiles({name:'scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(scene))});
  await page.locator('#hierarchy button').first().click();assert.equal(await page.locator('#scriptSource').inputValue(),source);
  assert.equal(await page.evaluate(()=>globalThis.__executed),undefined);
  await page.waitForFunction(()=>!document.querySelector('#buildApk').disabled);
  page.once('dialog',dialog=>dialog.dismiss());await page.locator('#buildApk').click();assert.equal(requests.length,0);
  page.once('dialog',dialog=>dialog.accept());
  await Promise.all([page.waitForEvent('download'),page.locator('#buildApk').click()]);
  assert.equal(requests.length,1);assert.ok(requests[0].url.endsWith('/apk'));
  assert.equal(requests[0].headers['x-astra-allow-scripts'],'yes');assert.equal(requests[0].scene.objects[0].components[0].source,source);
  const mixed=JSON.parse(fs.readFileSync('examples/native_script_physics_scene.json','utf8'));
  mixed.objects=[mixed.objects[1],mixed.objects[0],mixed.objects[2],mixed.objects[3]];
  await page.locator('#file').setInputFiles({name:'mixed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mixed))});
  const hierarchy=await page.locator('#hierarchy button').allTextContents();
  assert.match(hierarchy[0],/Scripted parent.*#1/);assert.match(hierarchy[1],/Animated child.*#2/);assert.match(hierarchy[2],/Сфера.*#3/);assert.match(hierarchy[3],/Платформа.*#4/);
  await page.locator('#hierarchy button').first().click();assert.equal(await page.locator('#bodyMode').isDisabled(),true);
  await page.locator('#hierarchy button').nth(2).click();assert.equal(await page.locator('#scriptToggle').isDisabled(),true);
  await page.locator('#add').click();assert.equal(await page.locator('#scriptToggle').isDisabled(),false);assert.equal(await page.locator('#bodyMode').isDisabled(),false);
  assert.equal(await page.evaluate(()=>globalThis.__executed),undefined);assert.deepEqual(errors,[]);
  console.log('Script editor, consent, APK dispatch and no execution in browser (SwiftShader) OK');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
