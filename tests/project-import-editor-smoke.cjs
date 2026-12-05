// Browser integration for backup, review, cancellation and concurrent edits.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.PROJECT_IMPORT_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#stats')?.textContent.includes('JS heap:'),null,{timeout:60000});
  await page.locator('#add').click();
  const original=await page.locator('#hierarchy button').allTextContents();
  const legacy=fs.readFileSync('examples/legacy_v1_scene.json');
  const input={name:'old.json',mimeType:'application/json',buffer:legacy};
  await page.locator('#file').setInputFiles(input);
  await page.locator('#migrationDialog').waitFor({state:'visible'});
  assert.match(await page.locator('#migrationSummary').textContent(),/v1 → v6/);
  assert.equal(await page.locator('#migrationContinue').isDisabled(),true);
  await page.locator('#migrationCancel').click();
  await page.waitForFunction(()=>!document.querySelector('#open').disabled);
  assert.deepEqual(await page.locator('#hierarchy button').allTextContents(),original);
  await page.locator('#file').setInputFiles(input);
  await page.locator('#migrationDialog').waitFor({state:'visible'});
  const [report]=await Promise.all([page.waitForEvent('download'),page.locator('#migrationReport').click()]);
  const content=JSON.parse(fs.readFileSync(await report.path(),'utf8'));assert.equal(content.sourceVersion,1);assert.equal(content.targetVersion,6);
  const [backup]=await Promise.all([page.waitForEvent('download'),page.locator('#migrationBackup').click()]);
  assert.equal(backup.suggestedFilename(),'old.json.backup.json');assert.deepEqual(fs.readFileSync(await backup.path()),legacy);
  await page.locator('#migrationContinue').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('v1 → v6'));
  assert.equal(await page.locator('#hierarchy button').count(),2);
  assert.match(await page.locator('#hierarchy button').nth(1).textContent(),/Потомок/);
  const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const scene=JSON.parse(fs.readFileSync(await saved.path(),'utf8'));
  assert.equal(scene.version,6);assert.equal(scene.objects[1].parentId,'root');assert.deepEqual(scene.objects[0].position,[1,2,3]);
  scene.objects[0].futureFlag={field:'original must survive in backup'};
  const future=Buffer.from(JSON.stringify(scene));
  await page.locator('#file').setInputFiles({name:'future.json',mimeType:'application/json',buffer:future});
  await page.locator('#migrationDialog').waitFor({state:'visible'});
  assert.match(await page.locator('#migrationSummary').textContent(),/Не сохраняется: \/objects\/0\/futureFlag/);
  await page.evaluate(()=>{window.__originalCreateURL=URL.createObjectURL;URL.createObjectURL=()=>{throw Error('blocked');};});
  await page.locator('#migrationBackup').click();
  assert.equal(await page.locator('#migrationContinue').isDisabled(),true);
  await page.evaluate(()=>{URL.createObjectURL=window.__originalCreateURL;});
  const [backup2]=await Promise.all([page.waitForEvent('download'),page.locator('#migrationBackup').click()]);
  assert.deepEqual(fs.readFileSync(await backup2.path()),future);
  // A programmatic edit while the modal is open must abort replacement.
  await page.evaluate(()=>document.querySelector('#add').click());
  await page.locator('#migrationContinue').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('открытие отменено'));
  assert.equal(await page.locator('#hierarchy button').count(),3);
  // A slow file read must not overwrite edits made after selection.
  await page.evaluate(()=>{
    window.__text=File.prototype.text;
    File.prototype.text=function(){const f=this;return new Promise(resolve=>{window.__finishRead=()=>window.__text.call(f).then(resolve);});};
  });
  await page.locator('#file').setInputFiles(input);
  await page.waitForFunction(()=>typeof window.__finishRead==='function');
  await page.locator('#add').click();
  await page.evaluate(()=>{window.__finishRead();File.prototype.text=window.__text;});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('открытие отменено'));
  assert.equal(await page.locator('#hierarchy button').count(),4);
  const invalid={...scene,version:999};
  await page.locator('#file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Ошибка:'));
  assert.equal(await page.locator('#migrationDialog').isVisible(),false);
  assert.equal(await page.locator('#hierarchy button').count(),4);
  await page.waitForFunction(()=>!document.querySelector('#open').disabled);
  const duplicate=fs.readFileSync('examples/invalid_duplicate_keys_scene.json');
  await page.locator('#file').setInputFiles({name:'duplicates.json',mimeType:'application/json',buffer:duplicate});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Повторяющийся ключ JSON'));
  assert.equal(await page.locator('#migrationDialog').isVisible(),false);
  assert.equal(await page.locator('#hierarchy button').count(),4);
  // Open a model project, then inject a synchronous failure while starting a
  // replacement texture. The previous authoring scene must remain saveable.
  const meshSource=fs.readFileSync('examples/native_mesh_scene.json','utf8');
  const [oldMeshScene,newMeshScene]=await page.evaluate(async source=>{
    const {SceneProject}=await import('../engine/web/editor/sceneProject.js');
    const old=new SceneProject(JSON.parse(source)).data;
    const replacement=structuredClone(old);
    replacement.assets[0].source+='\n# changed mesh';
    replacement.assets[0].gltfMaterial={baseColor:[1,1,1],metallic:0,roughness:1,emissive:[0,0,0],doubleSided:true,texture:{uri:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a1EAAAAASUVORK5CYII=',width:1,height:1,wrapS:10497,wrapT:10497,minFilter:9729,magFilter:9729}};
    replacement.objects[0].name='New model';
    return [JSON.stringify(old),JSON.stringify(new SceneProject(replacement).data)];
  },meshSource);
  await page.waitForFunction(()=>!document.querySelector('#open').disabled);
  await page.locator('#file').setInputFiles({name:'mesh.json',mimeType:'application/json',buffer:Buffer.from(oldMeshScene)});
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Проект загружен');
  assert.match(await page.locator('#hierarchy button').textContent(),/Вращающаяся модель/);
  await page.evaluate(()=>{window.__realImage=window.Image;window.Image=class {constructor(){throw Error('injected texture failure');}};});
  try {
    await page.locator('#file').setInputFiles({name:'new-mesh.json',mimeType:'application/json',buffer:Buffer.from(newMeshScene)});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('injected texture failure'));
    assert.match(await page.locator('#status').textContent(),/сохраните текущий проект и перезагрузите редактор/);
    assert.match(await page.locator('#hierarchy button').textContent(),/Вращающаяся модель/);
    const [afterFailure]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(fs.readFileSync(await afterFailure.path(),'utf8')),JSON.parse(oldMeshScene));
  } finally {await page.evaluate(()=>{window.Image=window.__realImage;});}
  // Exercise the actual browser GLMesh constructor when allocation fails.
  await page.waitForFunction(()=>!document.querySelector('#open').disabled);
  await page.evaluate(()=>{window.__realCreateBuffer=WebGL2RenderingContext.prototype.createBuffer;WebGL2RenderingContext.prototype.createBuffer=function(){return null;};});
  try {
    await page.locator('#file').setInputFiles({name:'no-gpu-memory.json',mimeType:'application/json',buffer:Buffer.from(newMeshScene)});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('vertex buffer allocation failed'));
    assert.match(await page.locator('#hierarchy button').textContent(),/Вращающаяся модель/);
    const [afterGLFailure]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(fs.readFileSync(await afterGLFailure.path(),'utf8')),JSON.parse(oldMeshScene));
  } finally {await page.evaluate(()=>{WebGL2RenderingContext.prototype.createBuffer=window.__realCreateBuffer;});}
  assert.deepEqual(errors,[]);
  console.log('Editor import: backup, review, stale edits and staged texture / GL allocation failures OK');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
