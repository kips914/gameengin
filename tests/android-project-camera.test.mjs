import {existsSync,mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const java=process.env.JAVA_BIN||'/tmp/android-sdk/venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
const ecj=process.env.ECJ_JAR||'/tmp/android-sdk/ecj.jar';
const android=process.env.ANDROID_JAR||'/tmp/android-sdk/platforms/android-34/android.jar';
if(![java,ecj,android].every(existsSync)){console.log('SKIP Android camera host test: configure JAVA_BIN, ECJ_JAR, ANDROID_JAR');process.exit(0)}
const tmp=mkdtempSync(join(tmpdir(),'af-camera-'));
try {
 mkdirSync(join(tmp,'com/astraforge/engine/math'),{recursive:true});
 writeFileSync(join(tmp,'com/astraforge/engine/math/Mat4.java'),`package com.astraforge.engine.math; public class Mat4 {
 public float eyeX,eyeY,eyeZ,targetX,targetY,targetZ,fov;
 public Mat4 lookAt(Vec3 e,Vec3 t,Vec3 u){eyeX=e.x;eyeY=e.y;eyeZ=e.z;targetX=t.x;targetY=t.y;targetZ=t.z;return this;}
 public Mat4 perspective(float f,float a,float n,float far){fov=f;return this;}
 public static Mat4 multiply(Mat4 a,Mat4 b,Mat4 out){return out;} public Mat4 invert(Mat4 out){return out;}
 }`);
 writeFileSync(join(tmp,'CameraTest.java'),`import com.astraforge.engine.core.Camera;public class CameraTest {
 static void check(boolean b){if(!b)throw new AssertionError();}
 public static void main(String[] a){Camera c=new Camera();c.updateMatrices();check(c.position.z!=0);float before=c.position.z;
 c.setProjectView(1,2,3,1,2,-1021,65);c.shakeOffset.set(7,8,9);c.target.set(9,9,9);c.yawRad=1;c.pitchRad=1;c.distance=24;c.updateMatrices();
 check(c.position.x==1 && c.position.y==2 && c.position.z==3);check(c.viewMatrix.eyeZ==3 && c.viewMatrix.targetZ==-1021);check(c.projMatrix.fov==65);check(Math.abs(c.yawRad)<.00001f && Math.abs(c.pitchRad)<.00001f);
 c.target.set(-4,-4,-4);c.yawRad=2;c.updateMatrices();check(c.viewMatrix.eyeZ==3 && c.viewMatrix.targetZ==-1021 && c.yawRad==0);check(before!=c.position.z);
 System.out.println("Android static project camera host mock OK");}}`);
 execFileSync(java,['-jar',ecj,'-1.6','-nowarn','-bootclasspath',android,'-d',tmp,resolve('engine/android/com/astraforge/engine/math/Vec3.java'),resolve('engine/android/com/astraforge/engine/core/Camera.java'),join(tmp,'com/astraforge/engine/math/Mat4.java'),join(tmp,'CameraTest.java')],{stdio:'inherit'});
 execFileSync(java,['-cp',tmp,'CameraTest'],{stdio:'inherit'});
} finally {rmSync(tmp,{recursive:true,force:true})}
