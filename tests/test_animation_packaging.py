"""Maximum animation export must compile and keep all key data in the APK."""
import importlib.util
import json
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
TOOLS=[JAVA,SDK/'build-tools/aapt2',SDK/'build-tools/zipalign',SDK/'ecj.jar',SDK/'build-tools/lib/d8.jar',SDK/'build-tools/lib/apksigner.jar',SDK/'platforms/android-34/android.jar']

def maximum_project():
    objects=[]
    for i in range(256):
        keys=[]
        for j in range(64):
            # Unique floating-point values expose constant-pool overflows.
            v=(i*64+j)/31.12345
            keys.append({'time':j/63,'position':[v%999, -v%100, v/7],
                         'rotation':[v, -v*2, v*3],'scale':[.01+v%30,1,2]})
        objects.append({'id':'obj'+str(i),'name':'obj','shape':i%6,'material':i%10,
            'position':[i/257,-i/131,i/197],'rotation':[i*2.1234%360,i*3.2345%360,i*4.3456%360],'scale':[1,1,1], 'visible':True,
            'components':[{'type':'TransformAnimation','duration':1,'loop':bool(i%2),'keys':keys}]})
    return {'format':'AstraForgeScene','version':4,'name':'maximum',
            'environment':{'map':0,'sunAzimuth':42,'sunElevation':52},'objects':objects}

@unittest.skipUnless(shutil.which('node') and all(p.exists() for p in TOOLS),'Node or Android SDK tools missing')
class AnimationPackagingTests(unittest.TestCase):
    def test_maximum_animation_scene_apk(self):
        spec=importlib.util.spec_from_file_location('animation_build_scene',ROOT/'tools/build_scene.py')
        b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
        data=maximum_project();b.validate(data);blob=b.animation_bytes(data)
        self.assertEqual(len(blob),8+256*(53+64*44))
        self.assertNotIn('new ProjectAnimation.Key(',b.java_bootstrap(data))
        with tempfile.TemporaryDirectory(prefix='af-max-animation-') as d:
            path=Path(d);(path/'scene.json').write_text(json.dumps(data,indent=2),encoding='utf8');apk=path/'out.apk'
            self.assertGreater((path/'scene.json').stat().st_size,4*1024*1024)
            env=os.environ.copy();env.update(ANDROID_SDK_ROOT=str(SDK),JAVA_BIN=str(JAVA));env.pop('ASTRA_NATIVE_CORE',None)
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(path/'scene.json'),'--target','apk','--out',str(apk)],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=True,timeout=180)
            with zipfile.ZipFile(apk) as z:
                self.assertEqual(z.read('assets/astraproject/animation.bin'),blob)
                self.assertIn(b'ProjectAnimationLoader',z.read('classes.dex'))

if __name__=='__main__':unittest.main()
