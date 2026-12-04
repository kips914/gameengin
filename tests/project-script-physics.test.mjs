import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'af-script-physics-'));
const run=(cmd,args,options={})=>execFileSync(cmd,args,{encoding:'utf8',...options});
try {
 run('python3',['-c',`import json,sys;sys.path.insert(0,'tools');import build_scene as b;p=json.load(open('examples/native_script_physics_scene.json'));b.validate(p);open(sys.argv[1],'w').write(b.cpp_header(p,[]));open(sys.argv[2],'w').write(b.java_bootstrap(p,True,[],True));open(sys.argv[3],'wb').write(b.animation_bytes(p));open(sys.argv[4],'wb').write(b.script_bytes(p))`,join(tmp,'scene_generated.hpp'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'animation.bin'),join(tmp,'scripts.bin')]);
 // Instrument the C++ project/physics adapter, not the reused QuickJS or JNI objects.
 const nativeFlags=process.env.ASTRA_PROJECT_PHYSICS_SANITIZERS==='1'?['-O1','-g','-fsanitize=address,undefined','-fno-omit-frame-pointer']:['-O2'];
 const q=resolve('engine/third_party/quickjs'),objs=[];
 for(const n of ['quickjs','dtoa','cutils','libregexp','libunicode']) {
  let out=join(tmp,n+'.o');run('cc',['-std=gnu11','-O1','-fPIC','-D_GNU_SOURCE','-DASTRA_QUICKJS_NO_ATOMICS','-DCONFIG_VERSION="2026-06-04"','-I',q,'-c',join(q,n+'.c'),'-o',out]);objs.push(out);
 }
 run('g++',['-std=c++17',...nativeFlags,'-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),'-I',tmp,resolve('tests/project_script_physics.cpp'),...objs,'-lm','-o',join(tmp,'scene')]);
 const rows=run(join(tmp,'scene'),[]).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 assert.equal(rows.length,4);assert.ok(rows[0][2*16+13]<3);assert.ok(rows[3][2*16+13]>.3 && rows[3][2*16+13]<2);
 // Independent oracle for the sample script: local rotation and scale also
 // transform the animated child. The runtime receives float frame intervals.
 let scriptTime=0,snapshot=0;
 for(let frame=0;frame<500;frame++) {
  scriptTime+=frame===100?.25:Math.fround(1/60);
  if([0,59,239,499].includes(frame)) {
   const row=rows[snapshot++],wave=Math.sin(scriptTime),angle=wave*30*Math.PI/180,scale=1+.2*wave,y=1+.5*wave;
   for(const [field,value] of [[0,scale*Math.cos(angle)],[1,scale*Math.sin(angle)],[13,y],
      [16+12,4+2*scale*Math.cos(angle)],[16+13,y+2*scale*Math.sin(angle)]])
     assert.ok(Math.abs(row[field]-value)<3e-5,`script oracle frame ${frame}, matrix ${field}: ${row[field]} vs ${value}`);
  }
 }
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar',jni=process.env.JNI_INCLUDE_DIR||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
 if(![java,ecj,android,join(jni,'jni.h'),join(jni,'linux/jni_md.h')].every(existsSync)) {
  if(process.env.ASTRA_TEST_MAX_MIXED_RUNTIME==='1')throw Error('Maximum mixed runtime test requires JDK/SDK and JNI headers');
  console.log('Script + physics host JNI skipped: configure JDK/SDK and JNI headers');
 } else {
 run('g++',['-std=c++17','-O2','-Wall','-Wextra','-Werror','-Wno-unused-parameter','-shared','-fPIC','-pthread','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_scene_runtime_jni.cpp'),resolve('engine/native/android_sphere_world_jni.cpp'),...objs,'-lm','-o',join(tmp,'libastracore.so')]);
 const write=(name,text)=>writeFileSync(join(tmp,name),text);
 write('Context.java','package android.content;public class Context {public android.content.res.AssetManager getAssets(){return new android.content.res.AssetManager();}}');
 write('AssetManager.java','package android.content.res;public class AssetManager {public java.io.InputStream open(String path)throws java.io.IOException{return new java.io.FileInputStream(System.getProperty(path.endsWith("scripts.bin")?"af.scripts":"af.animation"));}}');
 write('Mesh.java','package com.astraforge.engine.graphics;public class Mesh {}');
 write('ProjectMeshLoader.java','package com.astraforge.engine.graphics;public class ProjectMeshLoader {public static Mesh loadPrimitive(Object c,int shape){return new Mesh();}}');
 write('Entity.java','package com.astraforge.engine.core;import com.astraforge.engine.graphics.Material;public class Entity {public Object rigidBody;public boolean visible,projectPrimitive;public com.astraforge.engine.graphics.Mesh projectMesh;public M modelMatrix=new M();public static class M{public float[] m=new float[16];}public Entity(){}public Entity(int id,String name,int shape,Material m){}public void setStaticProjectMatrix(float[] m){System.arraycopy(m,0,modelMatrix.m,0,16);}}');
 write('Scene.java','package com.astraforge.engine.core;public class Scene {public java.util.ArrayList<Entity> entities=new java.util.ArrayList<Entity>();public float sunAzimuthDeg,sunElevationDeg;public void updateSunVector(){}public int allocateId(){return 0;}public void addEntity(Entity e){entities.add(e);}}');
 write('AstraEngine.java','package com.astraforge.engine.core;public class AstraEngine {public android.content.Context projectAssetContext=new android.content.Context();public Scene scene=new Scene();public Entity heroEntity=new Entity();public Entity[] satellites={};public ProjectScriptScene script;public ProjectSpherePhysics physics;private NativeSceneBinding binding;public void loadMap(int i){}public void setTrafficLoadLevel(int i){}public void setProjectScriptScene(ProjectScriptScene s){script=s;}public void installProjectSpherePhysics(ProjectSpherePhysics p){if(binding!=null)binding.validatePhysics(p);physics=p;}public void installNativeSceneBinding(NativeSceneBinding b){b.validateScene(scene);b.validatePhysics(physics);b.apply();binding=b;}public void clearNativeSceneBinding(){binding.close();binding=null;}public void advance(double dt){physics.advance(dt);binding.advance(dt,physics);}}');
 const sources=['Context.java','AssetManager.java','Mesh.java','ProjectMeshLoader.java','Entity.java','Scene.java','AstraEngine.java','AstraProjectBootstrap.java'].map(n=>join(tmp,n));
 for(const n of ['ProjectAnimation','ProjectAnimationLoader','NativeSceneAnimation','ProjectScriptLoader','ProjectScriptScene','ProjectSpherePhysics','NativeSphereWorld','NativeSceneRuntime','NativeSceneBinding'])sources.push(resolve(`engine/android/com/astraforge/engine/core/${n}.java`));
 sources.push(resolve('engine/android/com/astraforge/engine/math/Vec3.java'),resolve('engine/android/com/astraforge/engine/graphics/Material.java'),resolve('tests/project_script_physics_jni.java'),resolve('tests/project_sphere_validation_jni.java'));
 run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,...sources]);
 console.log(run(java,[`-Djava.library.path=${tmp}`,'-cp',tmp,'ProjectSphereValidationJniTest']).trim());
 const result=run(java,[`-Djava.library.path=${tmp}`,`-Daf.scripts=${join(tmp,'scripts.bin')}`,`-Daf.animation=${join(tmp,'animation.bin')}`,'-cp',tmp,'ProjectScriptPhysicsJniTest']);
 const other=result.trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 assert.equal(other.length,rows.length);
 for(let i=0;i<rows.length;i++) {assert.equal(other[i].length,rows[i].length);for(let j=0;j<rows[i].length;j++)assert.ok(Number.isFinite(other[i][j])&&Math.abs(rows[i][j]-other[i][j])<3e-5,`frame ${i} matrix ${j}: ${rows[i][j]} vs ${other[i][j]}`);}
 console.log('Script, animated hierarchy and independent sphere physics match C++ / host Android JNI over 500 frames; restart preserves physics');
 // Query-enabled exported scene: every frame checks the script against a host
 // ray and an analytic rotated-platform oracle. Both platforms step physics first.
 run('python3',['-c',`import json,sys;sys.path.insert(0,'tools');import build_scene as b;p=json.load(open('examples/native_script_raycast_scene.json'));b.validate(p);open(sys.argv[1],'w').write(b.cpp_header(p,[]));open(sys.argv[2],'w').write(b.java_bootstrap(p,True,[],True));open(sys.argv[3],'wb').write(b.animation_bytes(p));open(sys.argv[4],'wb').write(b.script_bytes(p))`,join(tmp,'scene_generated.hpp'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'animation.bin'),join(tmp,'scripts.bin')]);
 run('g++',['-std=c++17',...nativeFlags,'-DASTRA_RAYCAST_TEST','-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),'-I',tmp,resolve('tests/project_script_physics.cpp'),...objs,'-lm','-o',join(tmp,'ray-scene')]);
 const rayRows=run(join(tmp,'ray-scene'),[]).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,...sources]);
 const javaRay=run(java,[`-Djava.library.path=${tmp}`,`-Daf.scripts=${join(tmp,'scripts.bin')}`,`-Daf.animation=${join(tmp,'animation.bin')}`,'-Daf.raycast=true','-cp',tmp,'ProjectScriptPhysicsJniTest']).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 assert.equal(rayRows.length,4);assert.equal(javaRay.length,4);
 for(let i=0;i<4;i++) {assert.equal(rayRows[i].length,javaRay[i].length);for(let j=0;j<rayRows[i].length;j++)assert.ok(Number.isFinite(javaRay[i][j])&&Math.abs(rayRows[i][j]-javaRay[i][j])<3e-5,`ray scene frame ${i} matrix ${j}`);}
 console.log('Script physics queries and body-node mapping: 500-frame C++ / host JNI parity and analytic rotated-platform oracle OK');
 // The follower is a child of an animated, rotated, nonuniformly scaled parent.
 // Every frame is checked against the body's independently read world position.
 run('python3',['-c',`import json,sys;sys.path.insert(0,'tools');import build_scene as b;p=json.load(open('examples/native_script_follow_scene.json'));b.validate(p);open(sys.argv[1],'w').write(b.cpp_header(p,[]));open(sys.argv[2],'w').write(b.java_bootstrap(p,True,[],True));open(sys.argv[3],'wb').write(b.animation_bytes(p));open(sys.argv[4],'wb').write(b.script_bytes(p))`,join(tmp,'scene_generated.hpp'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'animation.bin'),join(tmp,'scripts.bin')]);
 run('g++',['-std=c++17',...nativeFlags,'-DASTRA_FOLLOW_TEST','-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),'-I',tmp,resolve('tests/project_script_physics.cpp'),...objs,'-lm','-o',join(tmp,'follow-scene')]);
 const followRows=run(join(tmp,'follow-scene'),[]).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,...sources]);
 const javaFollow=run(java,[`-Djava.library.path=${tmp}`,`-Daf.scripts=${join(tmp,'scripts.bin')}`,`-Daf.animation=${join(tmp,'animation.bin')}`,'-Daf.follow=true','-cp',tmp,'ProjectScriptPhysicsJniTest']).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
 assert.equal(followRows.length,4);assert.equal(javaFollow.length,4);
 for(let i=0;i<4;i++) {assert.equal(followRows[i].length,javaFollow[i].length);for(let j=0;j<followRows[i].length;j++)assert.ok(Number.isFinite(javaFollow[i][j])&&Math.abs(followRows[i][j]-javaFollow[i][j])<3e-5,`follow scene frame ${i} matrix ${j}`);}
 console.log('Script follows physics under an animated nonuniform parent: 500-frame C++ / host JNI and position oracle OK');
 if(process.env.ASTRA_TEST_MAX_MIXED_RUNTIME==='1') for(const [heavy,rayStress] of [[false,false],[true,false],...(process.env.ASTRA_TEST_MAX_RAY_RUNTIME==='1'?[[true,true]]:[])]) {
  run('python3',['-c',`import sys\nsys.path.insert(0,'tests')\nfrom test_max_mixed_scene import b,maximum_mixed_project\np=maximum_mixed_project(static_heavy=sys.argv[5]=='1')\nif sys.argv[6]=='1':\n source='function update(dt,self){let h,b;for(let i=0;i<16;i++){h=self.raycast(i<8?0:1000,10,0,0,-1,0,50,-1,i<8?1:2);if((i<8&&h!==null&&h.kind!==0)||(i>=8&&(h===null||h.kind!==1||h.nodeIndex!==-1)))throw 2;b=i<8?self.body(i):self.bodyForNode(143);let p=self.worldToParent(4,5,6);if(p.x!==4||p.y!==5||p.z!==6)throw 3;}if(self.bodyCount!==128||b===null||b.index!==127||b.nodeIndex!==143)throw 1;self.x=h===null?0:h.distance;self.y=b.position.y;self.z=b.velocity.y;}'\n for obj in p['objects'][:16]:obj['components'][0]['source']=source+' '*(16384-len(source))\nb.validate(p)\nopen(sys.argv[1],'w').write(b.cpp_header(p,[]))\nopen(sys.argv[2],'w').write(b.java_bootstrap(p,True,[],True))\nopen(sys.argv[3],'wb').write(b.animation_bytes(p))\nopen(sys.argv[4],'wb').write(b.script_bytes(p))`,join(tmp,'scene_generated.hpp'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'animation.bin'),join(tmp,'scripts.bin'),heavy?'1':'0',rayStress?'1':'0']);
  run('g++',['-std=c++17',...nativeFlags,'-Wall','-Wextra','-Werror','-Wno-unused-parameter','-I',resolve('.'),'-I',tmp,resolve('tests/project_script_physics.cpp'),...objs,'-lm','-o',join(tmp,'max-scene')]);
  const maxRows=run(join(tmp,'max-scene'),[],{timeout:180000,maxBuffer:8*1024*1024}).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
  run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,...sources,resolve('tests/max_mixed_physics_jni.java')]);
  const javaRows=run(java,[`-Djava.library.path=${tmp}`,`-Daf.scripts=${join(tmp,'scripts.bin')}`,`-Daf.animation=${join(tmp,'animation.bin')}`,'-cp',tmp,'MaxMixedPhysicsJniTest'],{timeout:180000,maxBuffer:8*1024*1024}).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
  assert.equal(maxRows.length,4);assert.equal(javaRows.length,4);
  for(let i=0;i<4;i++) {assert.equal(maxRows[i].length,256*16);assert.equal(javaRows[i].length,maxRows[i].length);for(let j=0;j<maxRows[i].length;j++)assert.ok(Number.isFinite(javaRows[i][j])&&Math.abs(maxRows[i][j]-javaRows[i][j])<1e-3,`max frame ${i} matrix ${j}: ${maxRows[i][j]} vs ${javaRows[i][j]}`);}
  console.log(`Maximum mixed scene (${heavy?'112 static objects':'111 animations'}${rayStress?', 256 filtered rays, 256 body reads and 256 coordinate conversions per frame, including 128 full node lookups':''}): 500-frame C++ / host JNI parity for 256 objects, 16 scripts and 128 dynamic bodies OK`);
 }

 }
} finally {rmSync(tmp,{recursive:true,force:true});}
