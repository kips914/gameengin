// Optional browser integration: set CHROME_BIN and NODE_PATH for playwright-core.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.PROFILER_UI_URL || 'http://127.0.0.1:8001';
(async()=>{
 if(!process.env.CHROME_BIN)throw Error('Set CHROME_BIN to a Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true});page.setDefaultNavigationTimeout(90000);const errors=[];page.on('pageerror',e=>errors.push(e.stack));
  await page.goto(base+'/visual-editor/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#stats')?.textContent.includes('JS heap:'),null,{timeout:60000});
  let [download]=await Promise.all([page.waitForEvent('download'),page.locator('#saveProfiler').click()]);
  let report=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.equal(report.format,'AstraForgeProfiler');assert.equal(report.platform,'web');assert.ok(report.metrics.drawCalls!==null);assert.ok(report.metrics.frameWorkWallMs>=0);
  await page.goto(base+'/studio/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#ProfilerReadout')?.textContent.includes('JS heap:'),null,{timeout:60000});
  await page.locator('[data-tab="tab-phy"]').click();
  [download]=await Promise.all([page.waitForEvent('download'),page.locator('#btnProfilerJson').click()]);
  report=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(report.platform,'web');assert.equal(report.version,1);assert.ok(report.metrics.drawCalls!==null);
  assert.deepEqual(errors,[]);console.log('Editor and Studio display and download valid profiler snapshots (SwiftShader)');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
