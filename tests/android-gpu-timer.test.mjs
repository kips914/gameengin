import {existsSync,mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
const ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar';
const android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
if(![java,ecj,android].every(existsSync)){console.log('Android GPU timer test skipped: configure JAVA_BIN, ECJ_JAR, ANDROID_JAR');process.exit(0)}
const tmp=mkdtempSync(join(tmpdir(),'af-android-gpu-'));
try {
 mkdirSync(join(tmp,'android/opengl'),{recursive:true});
 writeFileSync(join(tmp,'android/opengl/GLES30.java'),`package android.opengl; public class GLES30 {
 public static final int GL_NUM_EXTENSIONS=0x821D,GL_EXTENSIONS=0x1F03;public static boolean extension=true,event=false,ready=false;public static int bits=64,current=0,next=1,result=2500000,deleted=0;
 public static void glGetIntegerv(int p,int[] v,int o){v[o]=p==GL_NUM_EXTENSIONS?1:event?1:0;if(p!=GL_NUM_EXTENSIONS)event=false;}
 public static String glGetStringi(int p,int i){return extension?"GL_EXT_disjoint_timer_query":"GL_EXT_disjoint_timer_query_extra";}
 public static void glGetQueryiv(int target,int name,int[] v,int o){v[o]=name==0x8864?bits:current;}
 public static void glGenQueries(int n,int[] v,int o){v[o]=next++;} public static void glDeleteQueries(int n,int[] v,int o){deleted++;}
 public static void glBeginQuery(int target,int id){current=id;}public static void glEndQuery(int target){current=0;}
 public static void glGetQueryObjectuiv(int id,int p,int[] v,int o){v[o]=p==0x8867?(ready?1:0):result;}
 }`);
 writeFileSync(join(tmp,'BackendTest.java'),`import android.opengl.GLES30;import com.astraforge.engine.tools.*;public class BackendTest {
 static void check(boolean b){if(!b)throw new AssertionError();}public static void main(String[] a){
 GLES30.extension=false;check(!new GlesGpuTimerBackend().supported());GLES30.extension=true;GLES30.bits=32;check(!new GlesGpuTimerBackend().supported());GLES30.bits=64;
 GpuQueryTimer t=new GpuQueryTimer(new GlesGpuTimerBackend());check(t.begin());t.end();check(t.poll()==-1);GLES30.ready=true;check(t.poll()==2.5f);
 check(t.begin());t.end();GLES30.result=-1;check(t.poll()==-1);check(t.begin());t.end();GLES30.event=true;check(t.poll()==-1);check(GLES30.deleted==3);
 GLES30.current=99;check(!t.begin());check(GLES30.deleted==4);GLES30.current=0;t.close();
 GpuQueryTimer stolen=new GpuQueryTimer(new GlesGpuTimerBackend());check(stolen.begin());GLES30.current=99;stolen.end();check(GLES30.current==99 && stolen.poll()==-1);GLES30.current=0;
 GpuQueryTimer closing=new GpuQueryTimer(new GlesGpuTimerBackend());check(closing.begin());GLES30.current=88;closing.close();check(GLES30.current==88);GLES30.current=0;
 System.out.println("Android GLES timer backend mock OK");}}
 `);
 execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/tools/GpuQueryTimer.java'),resolve('engine/android/com/astraforge/engine/tools/GlesGpuTimerBackend.java'),resolve('tests/android_gpu_timer.java'),join(tmp,'android/opengl/GLES30.java'),join(tmp,'BackendTest.java')],{stdio:'inherit'});
 execFileSync(java,['-cp',tmp,'android_gpu_timer'],{stdio:'inherit'});
 execFileSync(java,['-cp',tmp,'BackendTest'],{stdio:'inherit'});
} finally {rmSync(tmp,{recursive:true,force:true})}
