import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar',jni=process.env.JNI_INCLUDE_DIR||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
if(![java,ecj,android,join(jni,'jni.h'),join(jni,'linux/jni_md.h')].every(existsSync)){console.log('Sphere world host JNI skipped: configure JDK/SDK');process.exit(0)}
const tmp=mkdtempSync(join(tmpdir(),'af-sphere-jni-'));
try{
 execFileSync('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_sphere_world_jni.cpp'),'-o',join(tmp,'libastracore.so')],{stdio:'inherit'});
 writeFileSync(join(tmp,'Test.java'),`import com.astraforge.engine.core.NativeSphereWorld;import java.util.Arrays;
 public class Test {static void check(boolean v){if(!v)throw new Error();}public static void main(String[] a){
 float[] b={0,3,0,0,0,0,0,0,0,.5f,1,0,.5f};float[] cfg={0,-9.81f,0,.5f};int[] types={0};float[] shape={0,-.5f,0,0,0,0,1,5,.5f,5};
 for(int i=0;i<600;i++)NativeSphereWorld.step(b,cfg,4,types,shape,null,null,1f/120f);check(Math.abs(b[1]-.5)<.002&&Math.abs(b[4])<.001);
 float[] surface={1,0};float[] moving={0,.49f,0,1,-2,0,0,0,0,.5f,1,1,1};float[] noGravity={0,0,0,.5f};
 NativeSphereWorld.step(moving,noGravity,4,types,shape,null,null,surface,.001f);check(Math.abs(moving[3]-1)<.001&&Math.abs(moving[4]-2)<.001);
 moving=new float[]{0,.49f,0,1,-2,0,0,0,0,.5f,1,1,1};surface=new float[]{0,1};NativeSphereWorld.step(moving,noGravity,4,types,shape,null,null,surface,.001f);check(Math.abs(moving[3])<.001&&Math.abs(moving[4])<.001);
 float[] saved=moving.clone();try{NativeSphereWorld.step(moving,noGravity,4,types,shape,null,null,new float[]{-1,1},.001f);throw new Error();}catch(IllegalArgumentException ok){}check(Arrays.equals(saved,moving));
 try{NativeSphereWorld.step(moving,noGravity,4,types,shape,null,null,new float[]{1},.001f);throw new Error();}catch(IllegalArgumentException ok){}check(Arrays.equals(saved,moving));
 float[] before=b.clone();try{NativeSphereWorld.step(b,cfg,4,types,new float[2],null,null,1f/120f);throw new Error();}catch(IllegalArgumentException ok){}check(Arrays.equals(before,b));
 types[0]=3;shape=new float[]{0,0,0,0,0,0,1,0,0,0};float[] v={-5,0,-5,5,0,-5,0,0,5};int[] idx={0,1,2};b[1]=3;b[4]=0;
 for(int i=0;i<600;i++)NativeSphereWorld.step(b,cfg,4,types,shape,v,idx,1f/120f);check(Math.abs(b[1]-.5)<.002);
 idx[0]=-1;before=b.clone();try{NativeSphereWorld.step(b,cfg,4,types,shape,v,idx,1f/120f);throw new Error();}catch(IllegalArgumentException ok){}check(Arrays.equals(before,b));
 // Maximum number of dynamic bodies and static colliders, including the
 // extra floor allowed by the exported scene adapter.
 float[] maximumBodies=new float[128*13],maximumShapes=new float[128*10],maximumMaterials=new float[128*2];int[] maximumTypes=new int[128];
 for(int i=0;i<128;i++){int bi=i*13,si=i*10;maximumBodies[bi]=i*4;maximumBodies[bi+1]=3;maximumBodies[bi+9]=.5f;maximumBodies[bi+10]=1;maximumBodies[bi+12]=.5f;maximumShapes[si]=i*4;maximumShapes[si+1]=-10;maximumShapes[si+6]=1;maximumShapes[si+7]=1;maximumShapes[si+8]=1;maximumShapes[si+9]=1;maximumMaterials[i*2]=1;maximumMaterials[i*2+1]=.5f;}
 for(int i=0;i<60;i++)NativeSphereWorld.step(maximumBodies,cfg,4,maximumTypes,maximumShapes,null,null,maximumMaterials,1f/120f);
 for(int i=0;i<128;i++)check(maximumBodies[i*13+1]<3 && maximumBodies[i*13+1]>1);
 float[] tooMany=new float[129*13],copy=tooMany.clone();try{NativeSphereWorld.step(tooMany,cfg,4,maximumTypes,maximumShapes,null,null,maximumMaterials,1f/120f);throw new Error();}catch(IllegalArgumentException ok){}check(Arrays.equals(copy,tooMany));
 check(NativeSphereWorld.step(new float[0],cfg,4,new int[0],new float[0],null,null,1f/30f)==0);
 }}`);
 execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/core/NativeSphereWorld.java'),join(tmp,'Test.java')],{stdio:'inherit'});
 execFileSync(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'Test'],{stdio:'inherit'});console.log('Experimental sphere world host JNI and validation OK');
}finally{rmSync(tmp,{recursive:true,force:true})}
