import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
import {parseProjectObj} from '../engine/web/editor/objAssets.js';
const tmp=mkdtempSync(join(tmpdir(),'af-mesh-export-'));const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8'});
const write=(name,data)=>{const path=join(tmp,name);mkdirSync(join(path,'..'),{recursive:true});writeFileSync(path,data);};
try {
 const source=['# concave and unicode: ё','v 0 0 0','v 2 0 0','v 2 2 0','v 1 1 0','v 0 2 0','f 1 2 3 4 5'].join('\n');
 const p={format:'AstraForgeScene',version:4,name:'test',environment:{map:0,sunAzimuth:42,sunElevation:52},assets:[{id:'mesh',name:'m',format:'obj',source}],objects:[{id:'a',name:'a',shape:0,material:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],visible:true,assetId:'mesh',components:[]},{id:'b',name:'b',shape:0,material:1,position:[1,0,0],rotation:[0,0,0],scale:[1,1,1],visible:true,assetId:'mesh',components:[]}]};
 write('project.json',JSON.stringify(p));
 run('python3',['-c',`import json,sys;sys.path.insert(0,'tools');import build_scene as b\np=json.load(open(sys.argv[1]));b.validate(p);m=b.prepare_project_meshes(p);open(sys.argv[2],'w').write(b.cpp_header(p,m));open(sys.argv[3],'wb').write(b.mesh_bytes(m[0]))`,join(tmp,'project.json'),join(tmp,'scene.hpp'),join(tmp,'mesh.bin')]);
 write('mesh.cpp',`#include <cstdio>\n#include "scene.hpp"\nint main(){printf("%d %d %d %d\\n",ASTRA_PROJECT_MESH_COUNT,ASTRA_PROJECT_OBJECTS[0].asset,ASTRA_PROJECT_OBJECTS[1].asset,ASTRA_PROJECT_MESHES[0].indexCount);for(int i=0;i<ASTRA_PROJECT_MESHES[0].vertexValues;i++)printf("%.9g ",ASTRA_PROJECT_MESHES[0].vertices[i]);puts("");for(int i=0;i<ASTRA_PROJECT_MESHES[0].indexCount;i++)printf("%u ",ASTRA_PROJECT_MESHES[0].indices[i]);}`);
 run('g++',['-std=c++17','-I',resolve('.'),'-I',tmp,join(tmp,'mesh.cpp'),'-o',join(tmp,'mesh')]);
 const [header,verts,idx]=run(join(tmp,'mesh'),[]).trim().split('\n');assert.equal(header,'1 0 0 9');const web=parseProjectObj(source);
 verts.trim().split(/\s+/).map(Number).forEach((v,i)=>assert.ok(Math.abs(v-web.vertices[i])<1e-6));assert.deepEqual(idx.trim().split(/\s+/).map(Number),[...web.indices]);
 const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';const ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar';const android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
 if(existsSync(java)&&existsSync(ecj)&&existsSync(android)) {
  write('android/content/Context.java',`package android.content; public class Context {public android.content.res.AssetManager getAssets(){return null;}}`);
  write('android/content/res/AssetManager.java',`package android.content.res; public class AssetManager {public java.io.InputStream open(String s)throws java.io.IOException{return null;}}`);
  write('android/opengl/GLES30.java',`package android.opengl; import java.nio.Buffer; public class GLES30 {public static final int GL_ARRAY_BUFFER=1, GL_ELEMENT_ARRAY_BUFFER=2,GL_STATIC_DRAW=3,GL_FLOAT=4,GL_TRIANGLES=5,GL_LINES=6,GL_UNSIGNED_INT=7,GL_UNSIGNED_SHORT=8;public static int lastType;public static void glGenVertexArrays(int n,int[] a,int o){}public static void glGenBuffers(int n,int[] a,int o){}public static void glBindVertexArray(int n){}public static void glBindBuffer(int a,int b){}public static void glBufferData(int a,int b,Buffer c,int d){}public static void glEnableVertexAttribArray(int a){}public static void glVertexAttribPointer(int a,int b,int c,boolean d,int e,int f){}public static void glDrawElements(int a,int b,int c,int d){lastType=c;}}`);
  write('Test.java',`import java.io.*;import java.nio.*;import java.lang.reflect.*;import com.astraforge.engine.graphics.*;import android.opengl.GLES30;public class Test {
 static void check(boolean a){if(!a)throw new AssertionError();} static Object field(Mesh m,String n)throws Exception{Field f=Mesh.class.getDeclaredField(n);f.setAccessible(true);return f.get(m);}
 public static void main(String[] a)throws Exception{
  byte[] data=java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(a[0]));Mesh m=ProjectMeshLoader.read(new DataInputStream(new ByteArrayInputStream(data)));check(m.triangleCount==3);FloatBuffer v=(FloatBuffer)field(m,"vertexBuffer");IntBuffer idx=(IntBuffer)field(m,"intIndexBuffer");for(int i=0;i<v.capacity();i++)System.out.print(v.get(i)+" ");System.out.println();for(int i=0;i<idx.capacity();i++)System.out.print(idx.get(i)+" ");System.out.println();m.drawTriangles();check(GLES30.lastType==GLES30.GL_UNSIGNED_INT);m.drawWireframe();check(GLES30.lastType==GLES30.GL_UNSIGNED_INT);
  m=new Mesh(new float[24],new short[]{0,1,2},new short[]{0,1});m.drawTriangles();check(GLES30.lastType==GLES30.GL_UNSIGNED_SHORT);
  byte[] corrupt=data.clone();corrupt[corrupt.length-1]=(byte)255;try{ProjectMeshLoader.read(new DataInputStream(new ByteArrayInputStream(corrupt)));throw new AssertionError();}catch(IOException expected){}
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();DataOutputStream out=new DataOutputStream(bytes);out.writeInt(0x41464d31);out.writeInt(65537);out.writeInt(3);for(int i=0;i<65537*8;i++)out.writeFloat(0);out.writeInt(65536);out.writeInt(1);out.writeInt(0);out.close();Mesh big=ProjectMeshLoader.read(new DataInputStream(new ByteArrayInputStream(bytes.toByteArray())));IntBuffer large=(IntBuffer)field(big,"intIndexBuffer");check(large.get(0)==65536);big.drawTriangles();check(GLES30.lastType==GLES30.GL_UNSIGNED_INT);
 }}`);
  run(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,join(tmp,'android/content/Context.java'),join(tmp,'android/content/res/AssetManager.java'),join(tmp,'android/opengl/GLES30.java'),resolve('engine/android/com/astraforge/engine/graphics/Mesh.java'),resolve('engine/android/com/astraforge/engine/graphics/ProjectMeshLoader.java'),join(tmp,'Test.java')]);
  const [jv,ji]=run(java,['-cp',tmp,'Test',join(tmp,'mesh.bin')]).trim().split('\n');jv.trim().split(/\s+/).map(Number).forEach((v,i)=>assert.ok(Math.abs(v-web.vertices[i])<1e-6));assert.deepEqual(ji.trim().split(/\s+/).map(Number),[...web.indices]);
  console.log('Native mesh export matches Web C++ and Java buffers; 32-bit indices and corrupt data checked');
 } else console.log('Native mesh export matches Web C++; Java loader skipped (SDK tools unavailable)');
} finally {rmSync(tmp,{recursive:true,force:true});}
