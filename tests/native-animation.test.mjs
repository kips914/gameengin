import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {newProject,createObject} from '../engine/web/editor/sceneProject.js';
import {applyProjectToEngine} from '../engine/web/editor/sceneRuntime.js';
import {PhysicsWorld} from '../engine/web/physics/physicsWorld.js';

const key=(time,position,rotation,scale)=>({time,position,rotation,scale});
const p={...createObject('parent'),position:[2,-1,3],rotation:[10,20,30],scale:[2,0.6,1.5],components:[{type:'TransformAnimation',duration:2,loop:true,keys:[key(0,[.5,0,0],[0,0,0],[1,1,1]),key(1,[2,1,0],[0,90,0],[2,1,1]),key(2,[0,2,0],[0,180,0],[1,1,1])]}]};
const c={...createObject('child'),parentId:'parent',position:[1,2,3],rotation:[11,-20,40],scale:[1,2,1],components:[{type:'TransformAnimation',duration:1,loop:false,keys:[key(0,[0,0,0],[0,0,0],[1,1,1]),key(1,[0,2,1],[15,0,0],[1,2,1])]}]};
const g={...createObject('grandchild'),parentId:'child',position:[1,0,1],rotation:[22,31,0]};
const project={...newProject(),objects:[g,c,p]};
const tmp=mkdtempSync(join(tmpdir(),'af-animation-test-'));
const run=(cmd,args,options={})=>execFileSync(cmd,args,{encoding:'utf8',...options});
try {
  const json=join(tmp,'project.json');writeFileSync(json,JSON.stringify(project));
  run('python3',['-c',`import sys,json\nsys.path.insert(0,'tools')\nimport build_scene as b\np=json.load(open(sys.argv[1]));b.validate(p)\nopen(sys.argv[2],'w').write(b.cpp_header(p))\nopen(sys.argv[3],'w').write(b.java_bootstrap(p))\nopen(sys.argv[4],'w').write(b.java_bootstrap(p,True))
open(sys.argv[5],'wb').write(b.animation_bytes(p))`,json,join(tmp,'scene.hpp'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'NativeBootstrap.java'),join(tmp,'animation.bin')]);
  const times=[0,.5,1,2,3,5];
  const engine={entities:[],hero:{},satellites:[],worldMap:{currentMap:0},nextId:1,renderer:{hasHistory:true},physics:new PhysicsWorld(),setTrafficLoadLevel(){},updateSun(){}};
  applyProjectToEngine(engine,project,{simulate:true});
  const ids=['parent','child','grandchild']; let previous=0;
  const web=times.map(t=>{engine.projectAnimation.update(t-previous);previous=t;return ids.flatMap(id=>Array.from(engine.entities.find(e=>e.projectId===id).modelMatrix.m));});
  const cpp=`#include "scene.hpp"\n#include <cstdio>\nint main(){float m[ASTRA_PROJECT_COUNT][16];double ts[]={0,.5,1,2,3,5};for(double t:ts){astraAnimate(ASTRA_PROJECT_NODES,ASTRA_PROJECT_COUNT,t,m);for(int i=0;i<ASTRA_PROJECT_COUNT;i++)for(float x:m[i])std::printf("%.9g ",x);std::puts("");}}`;
  writeFileSync(join(tmp,'test.cpp'),cpp);
  run('g++',['-std=c++17','-I',resolve('.'),join(tmp,'test.cpp'),'-o',join(tmp,'test')]);
  function compare(out,label){
    const rows=out.trim().split('\n').map(line=>line.trim().split(/\s+/).map(Number));assert.equal(rows.length,times.length);
    rows.forEach((row,i)=>{assert.equal(row.length,web[i].length);row.forEach((v,j)=>assert.ok(Number.isFinite(v) && Math.abs(v-web[i][j])<3e-5,`${label} t=${times[i]} matrix index=${j}: ${v} vs ${web[i][j]}`));});
  }
  compare(run(join(tmp,'test'),[]),'C++');
  const java=process.env.JAVA_BIN || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
  const ecj=process.env.ECJ_JAR || '/tmp/android-sdk/ecj.jar';
  const android=process.env.ANDROID_JAR || '/tmp/android-sdk/platforms/android-34/android.jar';
  if(existsSync(java) && existsSync(ecj) && existsSync(android)) {
    mkdirSync(join(tmp,'classes'));
    writeFileSync(join(tmp,'Context.java'),'package android.content;public class Context {public android.content.res.AssetManager getAssets(){return new android.content.res.AssetManager();}}');
    writeFileSync(join(tmp,'AssetManager.java'),'package android.content.res;public class AssetManager {public java.io.InputStream open(String path)throws java.io.IOException{return new java.io.FileInputStream(System.getProperty("af.animation"));}}');
    writeFileSync(join(tmp,'Mesh.java'),'package com.astraforge.engine.graphics; public class Mesh {}');
    writeFileSync(join(tmp,'ProjectMeshLoader.java'),'package com.astraforge.engine.graphics; public class ProjectMeshLoader {public static Mesh loadPrimitive(Object context,int shape){return new Mesh();}}');
    writeFileSync(join(tmp,'Entity.java'),'package com.astraforge.engine.core; import com.astraforge.engine.graphics.Material; public class Entity {public boolean visible,projectPrimitive; public com.astraforge.engine.graphics.Mesh projectMesh; public Entity(int id,String name,int shape,Material mat){} public void setStaticProjectMatrix(float[] m){} }');
    writeFileSync(join(tmp,'AstraEngine.java'),`package com.astraforge.engine.core; public class AstraEngine {public android.content.Context projectAssetContext=new android.content.Context();public Scene scene=new Scene(); public Entity heroEntity=new Entity(0,"",0,null); public Entity[] satellites={}; public ProjectAnimation anim; public void loadMap(int m){} public void setTrafficLoadLevel(int l){} public void installProjectAnimation(ProjectAnimation a,Entity[] e){anim=a;} public static class Scene {public float sunAzimuthDeg,sunElevationDeg; public void updateSunVector(){} public int allocateId(){return 0;} public void addEntity(Entity e){} }}`);
    writeFileSync(join(tmp,'Test.java'),`import com.astraforge.engine.core.*; public class Test {public static void main(String[] args){AstraEngine e=new AstraEngine();AstraProjectBootstrap.apply(e);double previous=0;for(double t:new double[]{0,.5,1,2,3,5}){e.anim.update(t-previous);previous=t;for(float[] row:e.anim.world)for(float v:row) System.out.print(v+" ");System.out.println();}}}`);
    run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',join(tmp,'classes'),resolve('engine/android/com/astraforge/engine/math/Vec3.java'),resolve('engine/android/com/astraforge/engine/graphics/Material.java'),join(tmp,'Mesh.java'),join(tmp,'ProjectMeshLoader.java'),join(tmp,'Entity.java'),join(tmp,'AstraEngine.java'),join(tmp,'AstraProjectBootstrap.java'),join(tmp,'Context.java'),join(tmp,'AssetManager.java'),resolve('engine/android/com/astraforge/engine/core/ProjectAnimationLoader.java'),resolve('engine/android/com/astraforge/engine/core/ProjectAnimation.java'),resolve('engine/android/com/astraforge/engine/core/NativeSceneAnimation.java'),join(tmp,'Test.java')]);
    compare(run(java,[`-Daf.animation=${join(tmp,'animation.bin')}`,'-cp',join(tmp,'classes'),'Test']),'Java');
    const jni=process.env.JNI_INCLUDE_DIR || '/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/include';
    if(existsSync(join(jni,'jni.h')) && existsSync(join(jni,'linux','jni_md.h'))) {
      run('g++',['-std=c++17','-shared','-fPIC','-O2','-Wall','-Wextra','-Werror','-I',jni,'-I',join(jni,'linux'),resolve('engine/native/android_animation_jni.cpp'),'-o',join(tmp,'libastracore.so')]);
      writeFileSync(join(tmp,'AstraProjectBootstrap.java'),run('python3',['-c',`import json,sys\nsys.path.insert(0,'tools')\nimport build_scene as b\nprint(b.java_bootstrap(json.load(open(sys.argv[1])),True))`,json]));
      run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-classpath',join(tmp,'classes'),'-d',join(tmp,'classes'),join(tmp,'AstraProjectBootstrap.java')]);
      compare(run(java,[`-Daf.animation=${join(tmp,'animation.bin')}`,`-Djava.library.path=${tmp}`,'-cp',join(tmp,'classes'),'Test']),'JNI shared C++');
      mkdirSync(join(tmp,'missing-lib'));
      assert.throws(()=>run(java,[`-Daf.animation=${join(tmp,'animation.bin')}`,`-Djava.library.path=${join(tmp,'missing-lib')}`,'-cp',join(tmp,'classes'),'Test'],{stdio:'pipe'}),e=>String(e.stderr).includes('UnsatisfiedLinkError'),'native mode must never fall back silently');
      writeFileSync(join(tmp,'BadNative.java'),`import com.astraforge.engine.core.ProjectAnimation; public class BadNative {static void bad(ProjectAnimation.Node n){try{new ProjectAnimation(new ProjectAnimation.Node[]{n},true);throw new AssertionError();}catch(IllegalStateException expected){}} public static void main(String[] a){float[] p={0,0,0},s={1,1,1},z={0,1,1};ProjectAnimation.Key[] none={};bad(new ProjectAnimation.Node(0,p,p,s,0,false,none));bad(new ProjectAnimation.Node(-1,p,p,z,0,false,none));ProjectAnimation.Key[] keys={new ProjectAnimation.Key(0,p,p,s),new ProjectAnimation.Key(0,p,p,s)};bad(new ProjectAnimation.Node(-1,p,p,s,1,false,keys));}}`);
      run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-classpath',join(tmp,'classes'),'-d',join(tmp,'classes'),join(tmp,'BadNative.java')]);
      run(java,[`-Djava.library.path=${tmp}`,'-cp',join(tmp,'classes'),'BadNative']);
      run('python3',['-c',`import sys
sys.path[:0]=['tools','tests']
import build_scene, test_animation_packaging
p=test_animation_packaging.maximum_project();build_scene.validate(p)
open(sys.argv[1],'wb').write(build_scene.animation_bytes(p))`,join(tmp,'max.bin')]);
      run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-classpath',join(tmp,'classes'),'-d',join(tmp,'classes'),resolve('tests/animation_loader_test.java')]);
      run(java,[`-Djava.library.path=${tmp}`,'-cp',join(tmp,'classes'),'AnimationLoaderTest',join(tmp,'max.bin')]);
      console.log('Maximum animation asset is validated and agrees between Java and host JNI');
      console.log('Host JNI executes the shared C++ animation core and rejects invalid hierarchy');
    } else console.log('Host JNI test skipped (set JNI_INCLUDE_DIR to JDK JNI headers)');
    console.log('Generated C++ and Java animation match Web at key boundaries, midpoints, loop and clamp');
  } else console.log('Generated C++ animation matches Web; Java test skipped (set JAVA_BIN, ECJ_JAR, ANDROID_JAR)');
} finally {rmSync(tmp,{recursive:true,force:true});}
