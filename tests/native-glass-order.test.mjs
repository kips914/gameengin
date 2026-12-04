import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve,dirname} from 'node:path';import {execFileSync} from 'node:child_process';
import {sortGlassBackToFront} from '../engine/web/renderer/renderQueue.js';
const tmp=mkdtempSync(join(tmpdir(),'af-glass-order-'));const run=(c,a)=>execFileSync(c,a,{encoding:'utf8'});
const write=(name,text)=>{const path=join(tmp,name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,text);};
try {
 const points=[[1,2,3],[11,2,3],[-9,2,3],[1,7,3],[1,2,4]],camera={x:1,y:2,z:3};
 const queue=points.map((p,i)=>({id:i,position:{x:p[0],y:p[1],z:p[2]}}));sortGlassBackToFront(queue,camera);const expected=queue.map(x=>x.id);assert.deepEqual(expected,[1,2,3,4,0]);
 write('main.cpp',`#include "pc-benchmark/glass_sort.hpp"\n#include <cstdio>\nint main(){std::vector<AstraGlassItem> v={{0,0},{1,100},{2,100},{3,25},{4,1}};astraSortGlass(v);for(auto x:v)printf("%d ",x.index);}`);
 run('g++',['-std=c++17','-I',resolve('.'),join(tmp,'main.cpp'),'-o',join(tmp,'main')]);assert.deepEqual(run(join(tmp,'main'),[]).trim().split(/\s+/).map(Number),expected);
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
 if(existsSync(java)&&existsSync(ecj)&&existsSync(android)) {
  write('com/astraforge/engine/core/Entity.java',`package com.astraforge.engine.core;import com.astraforge.engine.math.Vec3;public class Entity {public final int id;public final Vec3 position;public Entity(int i,float x,float y,float z){id=i;position=new Vec3(x,y,z);}}`);
  write('Test.java',`import com.astraforge.engine.core.Entity;import com.astraforge.engine.math.Vec3;import com.astraforge.engine.graphics.GlassRenderQueue;import java.util.*;public class Test {public static void main(String[] a){List<Entity> q=new ArrayList<Entity>();q.add(new Entity(0,1,2,3));q.add(new Entity(1,11,2,3));q.add(new Entity(2,-9,2,3));q.add(new Entity(3,1,7,3));q.add(new Entity(4,1,2,4));GlassRenderQueue.sort(q,new Vec3(1,2,3));for(Entity e:q)System.out.print(e.id+" ");}}`);
  run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/math/Vec3.java'),join(tmp,'com/astraforge/engine/core/Entity.java'),resolve('engine/android/com/astraforge/engine/graphics/GlassRenderQueue.java'),join(tmp,'Test.java')]);assert.deepEqual(run(java,['-cp',tmp,'Test']).trim().split(/\s+/).map(Number),expected);
  console.log('Windows and Android glass order matches Web including stable distance ties');
 } else console.log('Windows glass order matches Web; Android host test skipped (configure SDK)');
}finally{rmSync(tmp,{recursive:true,force:true});}
