'use strict';
// Real Chromium beforeunload behaviour; desktop close dialogs are separate.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
    await page.locator('#add').click();
    let dialog=page.waitForEvent('dialog',{timeout:10000});
    await page.evaluate(()=>setTimeout(()=>location.reload(),0));let warning=await dialog;
    assert.equal(warning.type(),'beforeunload');await warning.dismiss();assert.equal(page.isClosed(),false);
    await page.locator('#undo').click();assert.equal(await page.locator('#documentState').textContent(),'Новая сцена');
    assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented;}),false);
    // A focused field can contain changes that have not yet committed on blur.
    await page.locator('#sceneName').fill('Ещё не применено');
    assert.equal(await page.locator('#documentState').textContent(),'Новая сцена');
    dialog=page.waitForEvent('dialog',{timeout:10000});
    await page.evaluate(()=>setTimeout(()=>location.reload(),0));warning=await dialog;
    assert.equal(warning.type(),'beforeunload');await warning.dismiss();assert.equal(page.isClosed(),false);
    assert.equal(await page.locator('#sceneName').inputValue(),'Ещё не применено');
    await page.locator('#sceneName').fill('Новая сцена');await page.locator('#sceneName').blur();
    await page.locator('#file').setInputFiles('examples/native_script_raycast_scene.json');
    await page.waitForFunction(()=>document.querySelector('#sceneName').value==='Script raycast observes project sphere physics');
    assert.equal(await page.locator('#documentState').textContent(),'Нет изменений');
    await page.locator('#hierarchy button').first().click();await page.locator('#scriptSource').fill('unapplied draft');
    await page.locator('#hierarchy button').last().click();
    assert.match(await page.locator('#documentState').textContent(),/черновики/);
    dialog=page.waitForEvent('dialog',{timeout:10000});await page.evaluate(()=>setTimeout(()=>location.reload(),0));warning=await dialog;
    assert.equal(warning.type(),'beforeunload');await warning.dismiss();
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
