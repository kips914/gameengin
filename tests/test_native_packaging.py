"""Integration of APK packaging with host-only NDK shims.

This tests build plumbing/signing, NOT Android ABI correctness or execution:
all four test libraries are Linux host binaries and are never distributed.
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT=Path(__file__).resolve().parent.parent
SDK=Path(os.environ.get('ANDROID_SDK_ROOT','/tmp/android-sdk'))
JAVA=Path(os.environ.get('JAVA_BIN',str(SDK/'venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java')))
JNI=Path(os.environ.get('JNI_INCLUDE_DIR',str(SDK/'venv/lib/python3.11/site-packages/jdk4py/java-runtime/include')))
TOOLING=[JAVA,JNI/'jni.h',JNI/'linux/jni_md.h',SDK/'build-tools/aapt2',SDK/'build-tools/zipalign',SDK/'ecj.jar',SDK/'build-tools/lib/d8.jar',SDK/'build-tools/lib/apksigner.jar',SDK/'platforms/android-34/android.jar']

@unittest.skipUnless(shutil.which('g++') and all(p.exists() for p in TOOLING), 'host JNI compiler or Android SDK test tools missing')
class NativePackagingTests(unittest.TestCase):
    def test_apk_packaging_uses_native_code_for_all_named_abis(self):
        with tempfile.TemporaryDirectory(prefix='af-fake-ndk-test-') as tmp:
            temp=Path(tmp); ndk=temp/'ndk'; bindir=ndk/'toolchains/llvm/prebuilt/linux-x86_64/bin'; bindir.mkdir(parents=True)
            wrapper='#!/bin/sh\nexec g++ -I"'+str(JNI)+'" -I"'+str(JNI/'linux')+'" "$@"\n'
            for name in ('aarch64-linux-android24','armv7a-linux-androideabi24','x86_64-linux-android24','i686-linux-android24'):
                compiler=bindir/(name+'-clang++');compiler.write_text(wrapper);compiler.chmod(0o755)
            out=temp/'scene.apk'; key=temp/'dev.keystore'
            env=os.environ.copy();env.update(ANDROID_NDK_HOME=str(ndk),ANDROID_SDK_ROOT=str(SDK),JAVA_BIN=str(JAVA))
            # The isolated project build must not write through inherited output or key paths.
            env['ASTRA_APK_OUT']=str(temp/'wrong.apk');env['ASTRA_DEBUG_KEYSTORE']=str(temp/'wrong.keystore');env['ASTRA_NATIVE_SCRIPT']='1'
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(ROOT/'examples/native_animation_scene.json'),'--target','apk','--out',str(out),'--native-core','--debug-keystore',str(key)],cwd=ROOT,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180)
            self.assertFalse((temp/'wrong.apk').exists());self.assertFalse((temp/'wrong.keystore').exists());self.assertTrue(key.exists())
            with zipfile.ZipFile(out) as apk:
                names=set(apk.namelist())
                for abi in ('arm64-v8a','armeabi-v7a','x86_64','x86'):
                    blob=apk.read(f'lib/{abi}/libastracore.so')
                    self.assertTrue(blob.startswith(b'\x7fELF'))
                    self.assertIn(b'Java_com_astraforge_engine_core_NativePhysicsQueries_raycastNative',blob)
                    self.assertIn(b'Java_com_astraforge_engine_core_NativeVehicleSimulator_stepNative',blob)
                    self.assertIn(b'Java_com_astraforge_engine_core_NativeSphereWorld_stepNative',blob)
                    self.assertNotIn(b'Java_com_astraforge_engine_core_NativeSceneRuntime_createNative',blob)
                self.assertIn('classes.dex',names)
                self.assertIn(b'NativeSceneAnimation',apk.read('classes.dex'))
                self.assertIn(b'NativePhysicsQueries',apk.read('classes.dex'))
                self.assertIn(b'NativeVehicleSimulator',apk.read('classes.dex'))
                self.assertIn(b'NativeSphereWorld',apk.read('classes.dex'))
            # A generated physics bootstrap must also compile and be packaged.
            phys=temp/'physics.apk'
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(ROOT/'examples/native_sphere_physics_scene.json'),'--target','apk','--out',str(phys),'--native-core','--debug-keystore',str(key)],cwd=ROOT,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180)
            with zipfile.ZipFile(phys) as apk:
                dex=apk.read('classes.dex')
                self.assertIn(b'ProjectSpherePhysics',dex)
                self.assertIn(b'installProjectSpherePhysics',dex)
                self.assertIn(b'Java_com_astraforge_engine_core_NativeSphereWorld_stepNative',apk.read('lib/x86_64/libastracore.so'))
            # Physics with two shared model sphere proxies: geometry and native
            # bootstrap must both survive the packaging path (host-only shim).
            model=temp/'model-physics.apk'
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(ROOT/'examples/native_model_physics_scene.json'),'--target','apk','--out',str(model),'--native-core','--debug-keystore',str(key)],cwd=ROOT,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180)
            with zipfile.ZipFile(model) as apk:
                self.assertIn('assets/astraproject/mesh0.bin',apk.namelist())
                self.assertIn(b'ProjectSpherePhysics',apk.read('classes.dex'))
                self.assertIn(b'Java_com_astraforge_engine_core_NativeSphereWorld_stepNative',apk.read('lib/x86_64/libastracore.so'))

            # Explicit script opt-in compiles and packages host-only ELF shims;
            # this checks plumbing, never real Android ABI compatibility.
            scripted=temp/'scripted.apk'
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(ROOT/'examples/native_script_scene.json'),'--target','apk','--out',str(scripted),'--native-core','--native-script-core','--allow-scripts','--debug-keystore',str(key)],cwd=ROOT,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=300)
            with zipfile.ZipFile(scripted) as apk:
                self.assertIn(b'NativeSceneRuntime',apk.read('classes.dex'))
                self.assertIn(b'ProjectScriptScene',apk.read('classes.dex'))
                self.assertTrue(apk.read('assets/astraproject/scripts.bin').startswith(b'ASF1'))
                self.assertTrue(apk.read('assets/astraproject/animation.bin').startswith(b'AFA1'))
                for abi in ('arm64-v8a','armeabi-v7a','x86_64','x86'):
                    self.assertIn(b'Java_com_astraforge_engine_core_NativeSceneRuntime_createNative',apk.read(f'lib/{abi}/libastracore.so'))

if __name__=='__main__':unittest.main()
