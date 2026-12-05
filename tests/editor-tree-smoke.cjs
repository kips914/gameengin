'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.locator('#add').click();await page.locator('#objName').fill('Родитель');await page.locator('#objName').blur();
  await page.locator('#add').click();await page.locator('#objName').fill('Ребёнок');await page.locator('#objName').blur();
  await page.locator('#parent').selectOption({label:'Родитель'});await page.locator('#scriptToggle').click();
  assert.equal(await page.locator('#scriptCount').textContent(),'1');assert.match(await page.locator('#scriptList button').textContent(),/Ребёнок/);
  assert.equal(await page.locator('#hierarchy button').count(),2);
  await page.locator('#hierarchy .tree-toggle[role=button]').click();assert.equal(await page.locator('#hierarchy button').count(),1);
  await page.locator('#hierarchySearch').fill('Ребёнок');assert.equal(await page.locator('#hierarchy button').count(),2);
  assert.equal(await page.locator('#hierarchy .tree-toggle[role=button]').getAttribute('aria-disabled'),'true');
  await page.locator('#hierarchySearch').clear();assert.equal(await page.locator('#hierarchy button').count(),1);
  await page.locator('#scriptList button').click();assert.equal(await page.locator('#hierarchy button').count(),2);
  assert.equal(await page.locator('#objName').inputValue(),'Ребёнок');assert.equal(await page.evaluate(()=>document.activeElement?.id),'scriptSource');
  await page.locator('#scriptSource').fill('unapplied draft');await page.locator('#hierarchy button').first().click();
  await page.locator('#scriptList button').click();assert.equal(await page.locator('#scriptSource').inputValue(),'unapplied draft');
  assert.deepEqual(errors,[]);console.log('Hierarchy and script list browser integration OK');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
