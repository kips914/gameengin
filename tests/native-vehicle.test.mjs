import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-native-vehicle-'));
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8'});
try {
 const exe=join(tmp,'test');run('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-pedantic','-I',resolve('.'),resolve('tests/native_vehicle.cpp'),'-o',exe]);run(exe,[]);
 const java=process.env.JAVA_BIN || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
 const ecj=process.env.ECJ_JAR || '/tmp/android-sdk/ecj.jar';
 const android=process.env.ANDROID_JAR || '/tmp/android-sdk/platforms/android-34/android.jar';
 const jni=process.env.JNI_INCLUDE_DIR || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
 if(existsSync(java)&&existsSync(ecj)&&existsSync(android)&&existsSync(join(jni,'jni.h'))&&existsSync(join(jni,'linux','jni_md.h'))) {
   run('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_vehicle_jni.cpp'),'-o',join(tmp,'libastracore.so')]);
   writeFileSync(join(tmp,'Test.java'),`import com.astraforge.engine.core.NativeVehicleSimulator; import java.util.Arrays;
public class Test {static void check(boolean x){if(!x)throw new Error();}public static void main(String[] args){
float[] state={0,1.1f,0,0,0,0,1,0,0,0,0,0,0},config={1200,1000,1500,1000,0,-9.81f,0},wheels=new float[56],samples=new float[44],controls={0,0,0};
for(int i=0;i<4;i++){int k=i*14;wheels[k]=i%2==0?-1:1;wheels[k+2]=i<2?1:-1;wheels[k+3]=.4f;wheels[k+4]=1;wheels[k+5]=10000;wheels[k+6]=2400;wheels[k+7]=10000;wheels[k+8]=1;wheels[k+9]=2000;wheels[k+10]=1000;wheels[k+11]=3000;wheels[k+13]=i%2==0?-1:1;}
int[] types={0};float[] floor={0,-.5f,0,0,0,0,1,100,.5f,100};
for(int i=0;i<600;i++)NativeVehicleSimulator.step(state,config,wheels,types,floor,null,null,controls,true,1f/120f,samples);
check(Math.abs(state[1]-1.1057f)<.001f && samples[0]==1 && samples[5]>.99f && Math.abs(samples[8]-2943)<2);
controls[1]=.8f;for(int i=0;i<30;i++)NativeVehicleSimulator.step(state,config,wheels,types,floor,null,null,controls,true,1f/120f,samples);check(state[11]<-.1f);
controls[1]=0;NativeVehicleSimulator.step(state,config,wheels,types,floor,null,null,controls,true,1f/30f,samples);
float[] before=state.clone(),sampleBefore=samples.clone();try{NativeVehicleSimulator.step(state,config,wheels,types,floor,null,null,controls,true,1f,samples);throw new Error();}catch(IllegalArgumentException expected){}check(Arrays.equals(before,state)&&Arrays.equals(sampleBefore,samples));
float[] verts={-10,0,-10,10,0,-10,10,0,10,-10,0,10};int[] tris={0,1,2,0,2,3};float[] mesh={0,0,0,0,0,0,1,0,0,0};float[] flat={0,1.1f,0,0,0,0,1,0,0,0,0,0,0};NativeVehicleSimulator.step(flat,config,wheels,new int[]{3},mesh,verts,tris,controls,false,1f/120f,samples);check(samples[0]==1&&samples[5]>.99f);
}}`);
   run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/core/NativeVehicleSimulator.java'),join(tmp,'Test.java')]);
   run(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'Test']);
   console.log('Native suspension, tracked steering, traction, fixed stepping and host JNI OK');
 } else console.log('Native vehicle tests OK; host JNI test skipped (JDK/SDK not configured)');
} finally {rmSync(tmp,{recursive:true,force:true});}
