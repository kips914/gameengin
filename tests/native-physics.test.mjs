import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-native-physics-'));
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8'});
try {
 const exe=join(tmp,'test');run('g++',['-std=c++17','-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/native_physics.cpp'),'-o',exe]);run(exe,[]);
 const java=process.env.JAVA_BIN || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
 const ecj=process.env.ECJ_JAR || '/tmp/android-sdk/ecj.jar';
 const android=process.env.ANDROID_JAR || '/tmp/android-sdk/platforms/android-34/android.jar';
 const jni=process.env.JNI_INCLUDE_DIR || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
 if(existsSync(java)&&existsSync(ecj)&&existsSync(android)&&existsSync(join(jni,'jni.h'))&&existsSync(join(jni,'linux','jni_md.h'))) {
   run('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_physics_jni.cpp'),'-o',join(tmp,'libastracore.so')]);
   writeFileSync(join(tmp,'Test.java'),`import com.astraforge.engine.core.NativePhysicsQueries; public class Test {static void check(boolean v){if(!v)throw new Error();}static boolean eq(float a,float b){return Math.abs(a-b)<1e-5;} public static void main(String[] a){float[] pose={0,0,0,0,0,0,1};float[] ray={-5,0,0,1,0,0};NativePhysicsQueries.Hit h=NativePhysicsQueries.raycast(1,pose,new float[]{1},null,null,ray,10);check(h!=null&&eq(h.distance,4)&&eq(h.normal[0],-1));h=NativePhysicsQueries.raycast(0,pose,new float[]{1,2,3},null,null,ray,10);check(h!=null&&eq(h.distance,4));h=NativePhysicsQueries.raycast(2,pose,new float[]{1,2},null,null,new float[]{0,5,0,0,-1,0},10);check(h!=null&&eq(h.distance,2));float[] verts={-1,-1,0,1,-1,0,0,1,0};int[] indices={0,1,2};h=NativePhysicsQueries.raycast(3,pose,new float[]{},verts,indices,new float[]{0,0,5,0,0,-1},10);check(h!=null&&eq(h.distance,5)&&h.triangle==0&&eq(h.normal[2],1));check(NativePhysicsQueries.raycast(1,pose,new float[]{1},null,null,ray,3)==null);try{NativePhysicsQueries.raycast(3,pose,new float[]{},verts,new int[]{0,-1,2},ray,10);throw new Error();}catch(IllegalArgumentException expected){}try{NativePhysicsQueries.raycast(1,pose,new float[]{1},null,null,new float[]{0,0,0,0,0,0},10);throw new Error();}catch(IllegalArgumentException expected){}}}`);
   run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/core/NativePhysicsQueries.java'),join(tmp,'Test.java')]);
   run(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'Test']);
   console.log('Native ray queries: shapes, mesh, validation and host JNI OK');
 } else console.log('Native ray queries OK; host JNI test skipped (JDK/SDK not configured)');
} finally {rmSync(tmp,{recursive:true,force:true});}
