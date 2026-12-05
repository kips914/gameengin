'use strict';
// Renderer integration with a simulated desktop bridge; does not prove Electron filesystem behaviour.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(()=>{
      window.recoveryTest={writes:[],clears:0,decisions:[],tick:null,settings:{ANDROID_NDK_HOME:'/initial/ndk'},holdSave:false,resolveSave:null};
      const data={format:'AstraForgeScene',version:6,name:'Восстановлено',environment:{map:0,sunAzimuth:42,sunElevation:52},objects:[],assets:[]};
      window.astraStudio={desktop:true,beginRecovery:async()=>({state:'offered',bytes:new TextEncoder().encode(JSON.stringify(data))}),
        decideRecovery:async accepted=>{window.recoveryTest.decisions.push(accepted);},
        writeRecovery:async text=>{window.recoveryTest.writes.push(text);},
        clearRecovery:async()=>{window.recoveryTest.clears++;},
        diagnoseBuild:async target=>({format:'AstraForgeBuildDoctor',version:1,target,checks:[{label:'NDK',state:'missing',detail:'NDK не найден'}],missing:1,notice:'Версии не проверены'}),
        getToolSettings:async()=>({...window.recoveryTest.settings}),
        saveToolSettings:async env=>{window.recoveryTest.settings=Object.fromEntries(Object.entries(env).filter(([,v])=>v));return {cancelled:false,env:window.recoveryTest.settings};},
        saveScene:async()=>window.recoveryTest.holdSave?new Promise(resolve=>{window.recoveryTest.resolveSave=resolve;}):({cancelled:false,token:'saved'}),openScene:async()=>({cancelled:true})};
      const original=window.setInterval;
      window.setInterval=(fn,ms,...args)=>{if(ms===30000){window.recoveryTest.tick=fn;return 4321;}return original(fn,ms,...args);};
    });
    await page.goto((process.env.EDITOR_UI_URL||'http://127.0.0.1:8123')+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.recoveryTest.decisions.length===1);
    assert.deepEqual(await page.evaluate(()=>window.recoveryTest.decisions),[true]);
    assert.equal(await page.locator('#sceneName').inputValue(),'Восстановлено');
    await page.locator('#doctorApk').click();assert.match(await page.locator('#doctorReport').textContent(),/НЕТ · NDK: NDK не найден/);
    await page.locator('#toolSettings summary').click();await page.waitForFunction(()=>!document.querySelector('#saveToolSettings').disabled);
    assert.equal(await page.getByLabel('ANDROID_NDK_HOME').inputValue(),'/initial/ndk');
    await page.getByLabel('ANDROID_NDK_HOME').fill('/opt/ndk with spaces');await page.locator('#saveToolSettings').click();
    assert.equal(await page.evaluate(()=>window.recoveryTest.settings.ANDROID_NDK_HOME),'/opt/ndk with spaces');
    assert.equal(await page.locator('#doctorReport').textContent(),'');
    assert.match(await page.locator('#documentState').textContent(),/изменения/);
    await page.locator('#add').click();
    await page.evaluate(()=>window.recoveryTest.tick());
    await page.waitForFunction(()=>window.recoveryTest.writes.length===1);
    const snapshot=JSON.parse(await page.evaluate(()=>window.recoveryTest.writes[0]));
    assert.equal(snapshot.objects.length,1);assert.equal(snapshot.name,'Восстановлено');
    await page.locator('#save').click();await page.waitForFunction(()=>window.recoveryTest.clears===1);
    assert.equal(await page.locator('#documentState').textContent(),'Нет изменений');
    await page.locator('#add').click();assert.equal(await page.locator('#documentState').textContent(),'Есть изменения');
    await page.locator('#undo').click();assert.equal(await page.locator('#documentState').textContent(),'Нет изменений');
    await page.locator('#redo').click();assert.equal(await page.locator('#documentState').textContent(),'Есть изменения');
    await page.evaluate(()=>window.recoveryTest.holdSave=true);await page.locator('#save').click();
    await page.waitForFunction(()=>window.recoveryTest.resolveSave!==null);
    await page.locator('#undo').click();
    await page.evaluate(()=>window.recoveryTest.resolveSave({cancelled:false,token:'saved'}));
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('предыдущая версия'));
    assert.equal(await page.locator('#documentState').textContent(),'Есть изменения');
    await page.locator('#redo').click();assert.equal(await page.locator('#documentState').textContent(),'Нет изменений');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
