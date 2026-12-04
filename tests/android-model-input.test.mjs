import { existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const sdk=process.env.ANDROID_SDK_ROOT || '/tmp/android-sdk';
const java=process.env.JAVA_BIN || `${sdk}/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java`;
const ecj=process.env.ECJ_JAR || `${sdk}/ecj.jar`;
const android=process.env.ANDROID_JAR || `${sdk}/platforms/android-34/android.jar`;
if (![java,ecj,android].every(existsSync)) {
  console.log('Android model input test skipped: configure JAVA_BIN, ECJ_JAR, ANDROID_JAR');
  process.exit(0);
}
const tmp=mkdtempSync(join(tmpdir(),'af-model-input-'));
try {
  mkdirSync(join(tmp,'com/astraforge/engine/core'),{recursive:true});
  mkdirSync(join(tmp,'com/astraforge/engine/graphics'),{recursive:true});
  writeFileSync(join(tmp,'com/astraforge/engine/core/Entity.java'),`package com.astraforge.engine.core;import com.astraforge.engine.math.*;public class Entity {public Vec3 position=new Vec3(),scale=new Vec3();public Quat rotation=new Quat();}`);
  writeFileSync(join(tmp,'com/astraforge/engine/graphics/Mesh.java'),`package com.astraforge.engine.graphics;public class Mesh {public float[] vertices;public short[] indices;public Mesh(float[] v,short[] i,short[] w){vertices=v;indices=i;}}`);
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,
    resolve('engine/android/com/astraforge/engine/tools/BoundedModelInput.java'),resolve('tests/bounded_model_input.java'),
    resolve('engine/android/com/astraforge/engine/tools/ModelAssetLoader.java'),resolve('engine/android/com/astraforge/engine/math/Vec3.java'),resolve('engine/android/com/astraforge/engine/math/Quat.java'),
    join(tmp,'com/astraforge/engine/core/Entity.java'),join(tmp,'com/astraforge/engine/graphics/Mesh.java'),resolve('tests/android_model_import.java')],{stdio:'inherit'});
  execFileSync(java,['-cp',tmp,'bounded_model_input'],{stdio:'inherit'});
  execFileSync(java,['-cp',tmp,'android_model_import'],{stdio:'inherit'});
} finally {rmSync(tmp,{recursive:true,force:true});}
