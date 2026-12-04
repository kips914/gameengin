import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {EngineProfiler} from '../engine/web/tools/engineTools.js';
const keys=['fps','frameMs','renderThreadCpuMs','frameWorkWallMs','gpuRenderMs','physicsWallMs','projectPhysicsWallMs','jsHeapBytes','javaHeapBytes','nativeHeapBytes','processPssBytes','processWorkingSetBytes','drawCalls','triangles','renderWidth','renderHeight'].sort();
function valid(report,platform) {
 assert.equal(report.format,'AstraForgeProfiler');assert.equal(report.version,1);assert.equal(report.platform,platform);
 assert.deepEqual(Object.keys(report.metrics).sort(),keys);
 for(const x of Object.values(report.metrics))assert.ok(x===null || typeof x==='number' && Number.isFinite(x) && x>=0);
}
const p=new EngineProfiler(),first=p.snapshot();valid(first,'web');assert.ok(Object.values(first.metrics).every(v=>v===null));
p.recordWork(2.5,3.5,8192);p.record(.25,4.5,0,7,14,800,600);
const web=p.snapshot();valid(web,'web');assert.equal(web.metrics.fps,4);assert.equal(web.metrics.frameMs,250);assert.equal(web.metrics.jsHeapBytes,8192);assert.equal(web.metrics.renderThreadCpuMs,null);
assert.equal(first.metrics.drawCalls,null,'snapshots do not change after new frames');
p.recordWork(1,2,0.5);p.record(2,NaN,0,-1,NaN,-1,600);const bad=p.snapshot();assert.equal(bad.metrics.jsHeapBytes,null);assert.equal(bad.metrics.fps,null);assert.equal(bad.metrics.physicsWallMs,null);assert.equal(bad.metrics.drawCalls,null);assert.equal(bad.metrics.triangles,null);assert.equal(bad.metrics.renderWidth,null);
const tmp=mkdtempSync(join(tmpdir(),'af-profiler-report-'));
try {
 const exe=join(tmp,'report');execFileSync('g++',['-std=c++17','-Wall','-Wextra','-pedantic','-I',resolve('.'),resolve('tests/native_profiler_report.cpp'),'-o',exe]);
 const windows=execFileSync(exe,[],{encoding:'utf8'}).trim().split('\n').map(JSON.parse);windows.forEach(x=>valid(x,'windows'));
 assert.ok(Object.values(windows[0].metrics).every(v=>v===null));assert.equal(windows[1].metrics.frameMs,16.5);assert.equal(windows[1].metrics.processWorkingSetBytes,1048576);
 assert.equal(windows[2].metrics.fps,null);assert.equal(windows[2].metrics.drawCalls,null);assert.equal(windows[2].metrics.processWorkingSetBytes,null);
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
 if([java,ecj,android].every(existsSync)) {
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/tools/EngineProfiler.java'),resolve('engine/android/com/astraforge/engine/tools/ProfilerReport.java'),resolve('tests/android_profiler_report.java')]);
  const samples=execFileSync(java,['-cp',tmp,'android_profiler_report'],{encoding:'utf8'}).trim().split('\n').map(JSON.parse);samples.forEach(x=>valid(x,'android'));
  assert.ok(Object.values(samples[0].metrics).every(v=>v===null));assert.equal(samples[1].metrics.renderThreadCpuMs,1.25);assert.equal(samples[1].metrics.javaHeapBytes,1024);assert.equal(samples[1].metrics.processPssBytes,4096);
  assert.equal(samples[2].metrics.fps,null);assert.equal(samples[2].metrics.physicsWallMs,null);assert.equal(samples[2].metrics.drawCalls,null);assert.equal(samples[2].metrics.javaHeapBytes,null);
 } else console.log('Android profiler report test skipped (configure JAVA_BIN, ECJ_JAR, ANDROID_JAR)');
 console.log('Web, Android and Windows profiler report schema, missing values and locale OK');
} finally {rmSync(tmp,{recursive:true,force:true});}
