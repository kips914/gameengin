"""End-to-end model asset packaging (not a device-rendering test)."""
import importlib.util
import base64
import struct
import zlib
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
@unittest.skipUnless(shutil.which('node') and all(p.exists() for p in TOOLS),'Node or Android SDK tools missing')
class MeshPackagingTests(unittest.TestCase):
    def test_apk_contains_exact_shared_mesh(self):
        spec=importlib.util.spec_from_file_location('mesh_build_scene',ROOT/'tools/build_scene.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
        data={'format':'AstraForgeScene','version':4,'name':'models','environment':{'map':0,'sunAzimuth':42,'sunElevation':52},
              'assets':[{'id':'model','name':'triangle','format':'obj','source':'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3'}],
              'objects':[{'id':'a','name':'a','shape':0,'material':0,'position':[0,0,0],'rotation':[0,0,0],'scale':[1,1,1],'visible':True,'assetId':'model','components':[]},
                         {'id':'b','name':'b','shape':0,'material':1,'position':[2,0,0],'rotation':[0,0,0],'scale':[1,1,1],'visible':True,'assetId':'model','components':[]}]}
        def chunk(kind, payload): return struct.pack('>I',len(payload))+kind+payload+struct.pack('>I',zlib.crc32(kind+payload))
        png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,1,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b'\x00\xff\x00\x00\xff'))+chunk(b'IEND',b'')
        data['objects'].append({'id':'primitive','name':'primitive','shape':5,'material':7,'position':[0,0,0],'rotation':[0,0,0],'scale':[1,1,1],'visible':True,'components':[]})
        data['version']=5;data['assets'][0]['gltfMaterial']={'baseColor':[.2,.4,.6],'metallic':.25,'roughness':.7,'emissive':[.1,.2,.3],'doubleSided':True,
            'texture':{'uri':'data:image/png;base64,'+base64.b64encode(png).decode(),'width':1,'height':1,'wrapS':33071,'wrapT':10497,'minFilter':9986,'magFilter':9729}}
        b.validate(data);mesh=b.prepare_project_meshes(data)[0];expected=b.mesh_bytes(mesh)
        java=b.java_bootstrap(data,meshes=[mesh]);self.assertIn('projectGltfMaterial=true',java);self.assertIn('projectTexture=gltfTextures[0]',java)
        self.assertIn('projectDoubleSided=true',java);self.assertEqual(java.count('ProjectTexture.load('),1)
        with tempfile.TemporaryDirectory(prefix='af-mesh-packaging-') as d:
            path=Path(d);(path/'scene.json').write_text(json.dumps(data),encoding='utf8');apk=path/'out.apk'
            env=os.environ.copy();env.update(ANDROID_SDK_ROOT=str(SDK),JAVA_BIN=str(JAVA));env.pop('ASTRA_NATIVE_CORE',None)
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(path/'scene.json'),'--target','apk','--out',str(apk)],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=True,timeout=180)
            with zipfile.ZipFile(apk) as z:
                self.assertEqual(z.read('assets/astraproject/mesh0.bin'),expected)
                self.assertEqual(z.read('assets/astraproject/image0.bin'),png)
                self.assertNotIn('assets/astraproject/mesh1.bin',z.namelist())
                self.assertEqual(z.read('assets/astraproject/primitive5.bin'),b.mesh_bytes(b.prepare_project_primitives(data)[0]))
                self.assertIn(b'ProjectMeshLoader',z.read('classes.dex'))
                self.assertIn(b'ProjectTexture',z.read('classes.dex'))
    def test_apk_embeds_only_used_shared_web_primitives(self):
        spec=importlib.util.spec_from_file_location('primitive_build_scene',ROOT/'tools/build_scene.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
        data={'format':'AstraForgeScene','version':5,'name':'shapes','environment':{'map':0,'sunAzimuth':42,'sunElevation':52},'assets':[],
              'objects':[{'id':'shape'+str(i),'name':'shape','shape':i,'material':0,'position':[0,0,0],'rotation':[0,0,0],'scale':[1,1,1],'visible':True,'components':[]} for i in range(6)]}
        data['objects'].append(dict(data['objects'][0],id='duplicate'))
        b.validate(data)
        primitives=b.prepare_project_primitives(data)
        java=b.java_bootstrap(data,meshes=[])
        self.assertEqual(java.count('loadPrimitive('),6)
        self.assertIn('a6.projectMesh=primitives[0]; a6.projectPrimitive=true;',java)
        with tempfile.TemporaryDirectory(prefix='af-primitive-packaging-') as d:
            path=Path(d);(path/'scene.json').write_text(json.dumps(data),encoding='utf8');apk=path/'out.apk'
            env=os.environ.copy();env.update(ANDROID_SDK_ROOT=str(SDK),JAVA_BIN=str(JAVA));env.pop('ASTRA_NATIVE_CORE',None)
            subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(path/'scene.json'),'--target','apk','--out',str(apk)],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=True,timeout=180)
            with zipfile.ZipFile(apk) as z:
                names=[n for n in z.namelist() if n.startswith('assets/astraproject/')]
                self.assertEqual(len(names),6)
                for primitive in primitives:
                    self.assertEqual(z.read('assets/astraproject/primitive%d.bin'%primitive['shape']),b.mesh_bytes(primitive))
                self.assertIn(b'loadPrimitive',z.read('classes.dex'))

if __name__=='__main__':unittest.main()
