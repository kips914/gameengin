import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createBeveledCubeData,createSphereData,createCylinderData,createTorusData,createCapsuleData,createConeData} from '../engine/web/renderer/meshFactory.js';
const tmp=mkdtempSync(join(tmpdir(),'af-primitives-'));
try {
 const p={format:'AstraForgeScene',version:4,name:'primitives',environment:{map:0,sunAzimuth:42,sunElevation:52},assets:[],objects:Array.from({length:6},(_,i)=>({id:'x'+i,name:'shape',shape:i,material:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],visible:true,components:[]}))};
 writeFileSync(join(tmp,'project.json'),JSON.stringify(p));
 execFileSync('python3',['-c',`import json,sys;sys.path.insert(0,'tools');import build_scene as b\np=json.load(open(sys.argv[1]));b.validate(p);open(sys.argv[2],'w').write(b.cpp_header(p,[]));open(sys.argv[3],'w').write(b.java_bootstrap(p,meshes=[]));[open(sys.argv[4]+'/primitive'+str(m['shape'])+'.bin','wb').write(b.mesh_bytes(m)) for m in b.prepare_project_primitives(p)]`,join(tmp,'project.json'),join(tmp,'scene.hpp'),join(tmp,'bootstrap.java'),tmp]);
 writeFileSync(join(tmp,'check.cpp'),`#include <cstdio>\n#include "scene.hpp"\nint main(int argc,char**argv){FILE*f=fopen(argv[1],"wb");for(int i=0;i<6;i++){const auto&m=ASTRA_PRIMITIVES[i];fwrite(&m.vertexValues,4,1,f);fwrite(&m.indexCount,4,1,f);fwrite(m.vertices,4,m.vertexValues,f);fwrite(m.indices,4,m.indexCount,f);}fclose(f);}`);
 execFileSync('g++',['-std=c++17','-I',resolve('.'),'-I',tmp,join(tmp,'check.cpp'),'-o',join(tmp,'check')]);execFileSync(join(tmp,'check'),[join(tmp,'data.bin')]);
 const web=[createBeveledCubeData(.62,3),createSphereData(.68,48,32),createCylinderData(.56,1.24,44),createTorusData(.54,.22,48,26),createCapsuleData(.45,.68,40,12),createConeData(.64,1.30,44)];
 const buf=readFileSync(join(tmp,'data.bin'));let pos=0;
 for(const m of web){let nv=buf.readInt32LE(pos),ni=buf.readInt32LE(pos+4);pos+=8;assert.equal(nv,m.vertices.length);assert.equal(ni,m.indices.length);for(const v of m.vertices){assert.ok(Math.abs(buf.readFloatLE(pos)-v)<1e-7);pos+=4;}for(const i of m.indices){assert.equal(buf.readUInt32LE(pos),i);pos+=4;}}
 assert.equal(pos,buf.length);
 const source=readFileSync(join(tmp,'bootstrap.java'),'utf8');
 for(let i=0;i<6;i++){assert.ok(source.includes(`loadPrimitive(e.projectAssetContext,${i})`));assert.ok(source.includes(`a${i}.projectMesh=primitives[${i}]; a${i}.projectPrimitive=true;`));}
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java',ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar',android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
 if(existsSync(java)&&existsSync(ecj)&&existsSync(android)) {
  const write=(path,data)=>{let name=join(tmp,path);mkdirSync(join(name,'..'),{recursive:true});writeFileSync(name,data);};
  write('android/content/Context.java',`package android.content;public class Context {private final android.content.res.AssetManager a;public Context(String path){a=new android.content.res.AssetManager(path);}public android.content.res.AssetManager getAssets(){return a;}}`);
  write('android/content/res/AssetManager.java',`package android.content.res;import java.io.*;public class AssetManager {String base;public AssetManager(String base){this.base=base;}public InputStream open(String path)throws IOException{return new FileInputStream(base+"/"+path.substring(path.lastIndexOf('/')+1));}}`);
  write('android/opengl/GLES30.java',`package android.opengl;import java.nio.Buffer;public class GLES30 {public static final int GL_ARRAY_BUFFER=1,GL_ELEMENT_ARRAY_BUFFER=2,GL_STATIC_DRAW=3,GL_FLOAT=4,GL_TRIANGLES=5,GL_LINES=6,GL_UNSIGNED_INT=7,GL_UNSIGNED_SHORT=8;public static void glGenVertexArrays(int n,int[]a,int o){}public static void glGenBuffers(int n,int[]a,int o){}public static void glBindVertexArray(int n){}public static void glBindBuffer(int a,int b){}public static void glBufferData(int a,int b,Buffer c,int d){}public static void glEnableVertexAttribArray(int a){}public static void glVertexAttribPointer(int a,int b,int c,boolean d,int e,int f){}public static void glDrawElements(int a,int b,int c,int d){}}`);
  write('Test.java',`import android.content.Context;import com.astraforge.engine.graphics.*;import java.lang.reflect.*;import java.nio.*;import java.io.*;public class Test {public static void main(String[] args)throws Exception {Context c=new Context(args[0]);DataOutputStream out=new DataOutputStream(new FileOutputStream(args[1]));for(int i=0;i<6;i++){Mesh m=ProjectMeshLoader.loadPrimitive(c,i);Field v=Mesh.class.getDeclaredField("vertexBuffer");Field x=Mesh.class.getDeclaredField("intIndexBuffer");v.setAccessible(true);x.setAccessible(true);FloatBuffer vb=(FloatBuffer)v.get(m);IntBuffer ib=(IntBuffer)x.get(m);out.writeInt(vb.capacity());out.writeInt(ib.capacity());for(int j=0;j<vb.capacity();j++)out.writeFloat(vb.get(j));for(int j=0;j<ib.capacity();j++)out.writeInt(ib.get(j));}out.close();try{ProjectMeshLoader.loadPrimitive(c,6);throw new AssertionError();}catch(IllegalArgumentException expected){}}}`);
  execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,join(tmp,'android/content/Context.java'),join(tmp,'android/content/res/AssetManager.java'),join(tmp,'android/opengl/GLES30.java'),resolve('engine/android/com/astraforge/engine/graphics/Mesh.java'),resolve('engine/android/com/astraforge/engine/graphics/ProjectMeshLoader.java'),join(tmp,'Test.java')]);
  execFileSync(java,['-cp',tmp,'Test',tmp,join(tmp,'java.bin')]);const j=readFileSync(join(tmp,'java.bin'));let q=0;
  for(const m of web){assert.equal(j.readInt32BE(q),m.vertices.length);assert.equal(j.readInt32BE(q+4),m.indices.length);q+=8;for(const v of m.vertices){assert.ok(j.readFloatBE(q)===v);q+=4;}for(const i of m.indices){assert.equal(j.readUInt32BE(q),i);q+=4;}}assert.equal(q,j.length);
  console.log('Windows and Android project primitive buffers match all six Web high-detail meshes');
 } else console.log('Windows project primitive buffers match Web; Android loader test skipped (configure SDK)');
} finally {rmSync(tmp,{recursive:true,force:true})}
