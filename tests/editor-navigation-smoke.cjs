'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.locator('.camera-settings summary').click();
  await page.waitForFunction(()=>document.querySelector('#cameraTarget').textContent.includes('0.00'));
  const before=await page.locator('#cameraTarget').textContent();
  await page.locator('#viewport').focus();await page.keyboard.down('w');
  try {await page.waitForFunction(value=>document.querySelector('#cameraTarget').textContent!==value,before,{timeout:15000});}
  finally {await page.keyboard.up('w');}
  const after=await page.locator('#cameraTarget').textContent();assert.notEqual(after,before);
  assert.equal(await page.locator('#documentState').textContent(),'Новая сцена');
  await page.locator('#cameraReset').click();
  await page.waitForFunction(()=>document.querySelector('#cameraTarget').textContent.includes('0.00, -0.05, 0.00'));
  await page.locator('#sceneName').fill('WASD test');await page.locator('#sceneName').blur();
  assert.equal(await page.locator('#sceneName').inputValue(),'WASD test');
  assert.deepEqual(errors,[]);console.log('Viewport navigation browser integration OK');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
