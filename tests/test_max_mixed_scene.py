"""Stress the combined scene limits; platform builds are explicit opt-in."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile
from test_animation_packaging import maximum_project

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('mixed_build_scene',ROOT/'tools/build_scene.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

def maximum_mixed_project(static_heavy=False):
    data=maximum_project();data['version']=6;data['name']='Maximum mixed native scene';data['assets']=[]
    prefix='function update(dt,self) { self.y += dt; self.rotation.z += dt*2; self.scale.x = 1 + .1*Math.sin(self.y); }'
    source=prefix+' '*(16384-len(prefix))
    for i,obj in enumerate(data['objects']):
        if i<16:obj['components']=[{'type':'Script','source':source}]
        elif i<144:
            obj.update(shape=1,position=[4*((i-16)%16),3+2*((i-16)//16),0],rotation=[0,0,0],scale=[1,1,1],
                components=[{'type':'RigidBody','mode':'dynamic','mass':1,'restitution':.2,'friction':.5}])
        elif i==144 or (static_heavy and i>144):
            obj.update(shape=0,position=[0,-.5,0] if i==144 else [4*((i-145)%16),-10-2*((i-145)//16),0],rotation=[0,0,0],scale=[2,2,2] if i==144 else [1,1,1],
                components=[{'type':'RigidBody','mode':'static','mass':1,'restitution':.2,'friction':.5}])
    return data

class MixedSceneTests(unittest.TestCase):
    def test_maximum_schema_and_asset_generation(self):
        p=maximum_mixed_project();b.validate(p)
        self.assertEqual(len(p['objects']),256)
        self.assertEqual(sum(len(b.component(o,'Script')['source'].encode('utf8')) for o in p['objects'] if b.component(o,'Script')),256*1024)
        bodies,indices,statics,shapes,materials=b.physics_data(b.ordered_objects(p),[],[])
        self.assertEqual(len(indices),128);self.assertEqual(len(statics),2)
        self.assertEqual(len(b.script_bytes(p)),8+16*(8+16384))
        self.assertEqual(len(b.animation_bytes(p)),8+256*53+111*64*44)
        self.assertIn('ASTRA_PROJECT_SCRIPT_COUNT=16',b.cpp_header(p,[]))
        bootstrap=b.java_bootstrap(p,True,[],True)
        self.assertIn('setProjectScriptScene',bootstrap);self.assertIn('installProjectSpherePhysics',bootstrap)

    def test_maximum_static_heavy_generation(self):
        p=maximum_mixed_project(static_heavy=True);b.validate(p)
        bodies,indices,statics,shapes,materials=b.physics_data(b.ordered_objects(p),[],[])
        self.assertEqual(len(indices),128);self.assertEqual(len(statics),113) # includes the implicit floor
        self.assertEqual(len(b.script_bytes(p)),8+16*(8+16384))
        self.assertEqual(len(b.animation_bytes(p)),8+256*53)
        self.assertIn('ASTRA_PHYSICS_STATIC_COUNT=113',b.cpp_header(p,[]))
        self.assertIn('installProjectSpherePhysics',b.java_bootstrap(p,True,[],True))

    def test_maximum_builds_opt_in(self):
        if os.environ.get('ASTRA_TEST_MAX_MIXED_BUILD')!='1':self.skipTest('Set ASTRA_TEST_MAX_MIXED_BUILD=1 and configure NDK/SDK/Zig for expensive build')
        data=maximum_mixed_project(static_heavy=os.environ.get('ASTRA_TEST_MIXED_STATIC_HEAVY')=='1');b.validate(data)
        with tempfile.TemporaryDirectory(prefix='af-mixed-maximum-') as d:
            temp=Path(d);scene=temp/'scene.json';scene.write_text(json.dumps(data,indent=2),encoding='utf8')
            exe=temp/'scene.exe';apk=temp/'scene.apk'
            common=[sys.executable,str(ROOT/'tools/build_scene.py'),str(scene)]
            def run(args):
                result=subprocess.run(common+args,cwd=ROOT,env=os.environ.copy(),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=900)
                self.assertEqual(result.returncode,0,result.stdout[-16000:])
            run(['--target','exe','--allow-scripts','--out',str(exe)])
            self.assertEqual(exe.read_bytes()[:2],b'MZ')
            run(['--target','apk','--native-core','--native-script-core','--allow-scripts','--out',str(apk)])
            with zipfile.ZipFile(apk) as z:
                self.assertEqual(z.read('assets/astraproject/animation.bin'),b.animation_bytes(data))
                self.assertEqual(z.read('assets/astraproject/scripts.bin'),b.script_bytes(data))
                self.assertIn(b'ProjectScriptScene',z.read('classes.dex'))
            # No statement about real ABI: run test_android_real_ndk.py separately.

if __name__=='__main__':unittest.main()
