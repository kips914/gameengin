import assert from 'node:assert/strict';
import {GpuTimer} from '../engine/web/tools/gpuTimer.js';
import {EngineProfiler,readJsHeapBytes} from '../engine/web/tools/engineTools.js';
import {mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

assert.equal(readJsHeapBytes(undefined),null);assert.equal(readJsHeapBytes({memory:{usedJSHeapSize:1024}}),1024);
assert.equal(readJsHeapBytes({memory:{usedJSHeapSize:1.5}}),null);assert.equal(readJsHeapBytes({get memory(){throw Error('blocked');}}),null);
assert.equal(readJsHeapBytes({memory:{get usedJSHeapSize(){throw Error('blocked');}}}),null);

function mock(supported=true){
 let next=0;const deleted=[],ext={TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2};
 return {ext,deleted,disjoint:false,lost:false,QUERY_RESULT_AVAILABLE:3,QUERY_RESULT:4,CURRENT_QUERY:5,checks:0,disjointAt:-1,
   getExtension:()=>supported?ext:null,isContextLost(){return this.lost},getParameter(){this.checks++;return this.disjoint||this.checks===this.disjointAt},
   getQuery(){return this.running||null},
   createQuery(){return {id:++next,available:false,ns:0}},deleteQuery(q){deleted.push(q)},
   beginQuery(target,q){assert.equal(target,1);this.running=q},endQuery(){this.running=null},
   getQueryParameter(q,p){return p===3?q.available:q.ns}};
}
{
 const gl=mock(false),timer=new GpuTimer(gl);assert.equal(timer.poll(),null);assert.equal(timer.begin(),false);timer.dispose();
}
{
 const gl=mock(),timer=new GpuTimer(gl);assert.equal(timer.poll(),null);assert.equal(timer.begin(),true);assert.equal(timer.begin(),false);
 const q=gl.running;timer.end();assert.equal(timer.poll(),null);q.available=true;q.ns=2500000;assert.equal(timer.poll(),2.5);assert.equal(gl.deleted.length,1);
 for(let i=0;i<4;i++){assert.ok(timer.begin());timer.end();}assert.equal(timer.begin(),false,'outstanding queries are bounded');
 gl.disjoint=true;assert.equal(timer.poll(),null);assert.equal(gl.deleted.length,5);assert.equal(timer.pending.length,0);
 gl.disjoint=false;assert.ok(timer.begin());let valid=gl.running;timer.end();valid.available=true;valid.ns=2000000;assert.equal(timer.poll(),2);
 assert.ok(timer.begin());let bad=gl.running;timer.end();bad.available=true;bad.ns=NaN;assert.equal(timer.poll(),null,'invalid result clears previous value');
 assert.ok(timer.begin());timer.end();gl.running=null;gl.disjointAt=gl.checks+2;timer.pending[0].available=true;assert.equal(timer.poll(),null,'disjoint during polling invalidates a ready result');
 gl.disjointAt=-1;assert.ok(timer.begin());const invalidActive=gl.running;gl.disjoint=true;assert.equal(timer.poll(),null);gl.disjoint=false;timer.end();assert.ok(gl.deleted.includes(invalidActive));assert.equal(timer.pending.length,0);
 gl.running={id:99};assert.equal(timer.begin(),false,'do not interrupt an external query');gl.running=null;
 assert.ok(timer.begin());timer.end();gl.lost=true;assert.equal(timer.poll(),null);assert.equal(timer.pending.length,0);timer.dispose();
}
{
 const gl=mock(),timer=new GpuTimer(gl);gl.beginQuery=()=>{};assert.equal(timer.begin(),false);assert.equal(gl.deleted.length,1);assert.equal(timer.pending.length,0);
}
{
 const gl=mock(),timer=new GpuTimer(gl);assert.ok(timer.begin());const other={id:99};gl.running=other;timer.end();assert.equal(gl.running,other,'do not end another user’s query');assert.equal(timer.poll(),null);
}
{
 const gl=mock(),timer=new GpuTimer(gl);gl.getQuery=()=>{throw Error('driver failure')};assert.equal(timer.begin(),false);assert.equal(timer.poll(),null);timer.dispose();
}
{
 const p=new EngineProfiler();assert.equal(p.hasFrameSamples,false);assert.equal(p.hasTimingSamples,false);assert.equal(p.gpuMs,null);p.recordWork(2.5,null,12345);assert.equal(p.gpuMs,null);assert.equal(p.jsHeapBytes,12345);
 p.record(1/60,3,4,7,9,64,64);assert.equal(p.physicsMs,3);assert.equal(p.techMs,4);
 for(let i=0;i<20;i++)p.record(1/60,3,4,7,9,64,64);
 assert.ok(p.hasFrameSamples);assert.ok(Math.abs(p.fps-60)<0.01);
 p.record(2,NaN,2,17,19,64,64);assert.equal(p.hasFrameSamples,false);assert.equal(p.hasTimingSamples,false);assert.equal(p.drawCalls,17);
 p.record(0,8,4,11,12,64,64);assert.equal(p.physicsMs,8);assert.equal(p.hasTimingSamples,true);assert.equal(p.drawCalls,11);
 p.record(.016,5,NaN,1,2,3,4);assert.equal(p.hasTimingSamples,true);assert.equal(p.hasTechSamples,false);
 p.record(.016,NaN,7,1,2,3,4);assert.equal(p.hasTimingSamples,false);assert.equal(p.hasTechSamples,true);assert.equal(p.techMs,7);
 p.recordWork(NaN,NaN,undefined);assert.equal(p.mainThreadWallMs,null);assert.equal(p.gpuMs,null);assert.equal(p.jsHeapBytes,null);
}
const java=process.env.JAVA_BIN || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
const ecj=process.env.ECJ_JAR || '/tmp/android-sdk/ecj.jar';
const android=process.env.ANDROID_JAR || '/tmp/android-sdk/platforms/android-34/android.jar';
if(existsSync(java)&&existsSync(ecj)&&existsSync(android)){
 const tmp=mkdtempSync(join(tmpdir(),'af-profiler-'));
 try{
  writeFileSync(join(tmp,'Test.java'),`import com.astraforge.engine.tools.EngineProfiler; public class Test { public static void main(String[] a){EngineProfiler p=new EngineProfiler();if(p.hasFrameSamples||p.threadCpuMs!=-1)throw new Error();p.recordWork(2,3);p.recordMemory(1024,2048);p.recordFrame(Float.NaN,Float.NaN,1,1,1,1,1);if(p.hasFrameSamples)throw new Error();for(int i=0;i<30;i++)p.recordFrame(1f/60f,2,3,1,2,3,4);if(!p.hasFrameSamples||Math.abs(p.currentFps-60)>0.01||p.physicsWallMs!=2||p.javaHeapUsedBytes!=1024||p.nativeHeapAllocatedBytes!=2048||p.threadCpuMs!=2)throw new Error();p.recordWork(Float.NaN,-1);if(p.threadCpuMs!=-1||p.workWallMs!=-1)throw new Error();}}`);
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/tools/EngineProfiler.java'),resolve('engine/android/com/astraforge/engine/tools/ProfilerReport.java'),join(tmp,'Test.java'),resolve('tests/android_profiler_snapshot.java')]);
  execFileSync(java,['-cp',tmp,'Test']);
  execFileSync(java,['-cp',tmp,'android_profiler_snapshot'],{stdio:'inherit'});
 } finally {rmSync(tmp,{recursive:true,force:true});}
 console.log('GPU timer, Web profiler and Android profiler calculations OK');
}else console.log('GPU timer and Web profiler OK; Android Java test skipped (configure JAVA_BIN, ECJ_JAR, ANDROID_JAR)');
