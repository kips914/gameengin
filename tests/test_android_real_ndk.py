"""Opt-in real NDK build; not a substitute for Android device/emulator testing."""
import importlib.util
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('verify_android_abi',ROOT/'tools/verify_android_abi.py')
abi=importlib.util.module_from_spec(spec);spec.loader.exec_module(abi)

class RealAndroidNdkTests(unittest.TestCase):
    def test_real_ndk_mixed_scene(self):
        if os.environ.get('ASTRA_TEST_REAL_NDK')!='1':self.skipTest('Set ASTRA_TEST_REAL_NDK=1 to run the real NDK cross-build')
        ndk_value=os.environ.get('ANDROID_NDK_HOME') or os.environ.get('ANDROID_NDK_ROOT')
        self.assertTrue(ndk_value,'Set ANDROID_NDK_HOME to an installed Android NDK')
        ndk=Path(ndk_value)
        self.assertTrue((ndk/'source.properties').is_file(),'NDK source.properties missing: not a complete NDK')
        candidates=list((ndk/'toolchains/llvm/prebuilt').glob('*/sysroot/usr/include/android/api-level.h'))
        self.assertTrue(candidates,'Android NDK sysroot headers are missing')
        readelf=shutil.which('readelf') or shutil.which('llvm-readelf')
        self.assertTrue(readelf,'readelf or llvm-readelf required to inspect linked dependencies')
        with tempfile.TemporaryDirectory(prefix='af-real-ndk-') as d:
            temp=Path(d);out=temp/'scene.apk';key=temp/'development.keystore'
            cmd=[sys.executable,str(ROOT/'tools/build_scene.py'),str(ROOT/'examples/native_script_physics_scene.json'),
                '--target','apk','--native-core','--native-script-core','--allow-scripts','--debug-keystore',str(key),'--out',str(out)]
            result=subprocess.run(cmd,cwd=ROOT,env=os.environ.copy(),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=1200)
            self.assertEqual(result.returncode,0,result.stdout[-16000:])
            self.assertEqual(abi.verify(out,True,True,True,True),tuple(abi.ABIS))
            with zipfile.ZipFile(out) as apk:
                self.assertEqual(apk.read('assets/astraproject/scripts.bin')[:4],b'ASF1')
                self.assertEqual(apk.read('assets/astraproject/animation.bin')[:4],b'AFA1')
                for name in abi.ABIS:
                    lib=temp/(name+'.so');lib.write_bytes(apk.read('lib/'+name+'/libastracore.so'))
                    dynamic=subprocess.run([readelf,'-d',str(lib)],capture_output=True,text=True,check=True).stdout
                    needed=re.findall(r'Shared library: \[([^\]]+)\]',dynamic)
                    self.assertIn('libc.so',needed,(name,needed))
                    self.assertFalse(any(x.endswith('.so.6') or x.startswith('ld-linux') or x=='libstdc++.so.6' for x in needed),(name,needed))
                    self.assertNotIn('libc++_shared.so',needed,'APK does not package the shared C++ runtime')

if __name__=='__main__':unittest.main()
