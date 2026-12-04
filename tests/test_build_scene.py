import importlib.util
import json
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('build_scene', Path(__file__).resolve().parent.parent/'tools'/'build_scene.py')
b=importlib.util.module_from_spec(spec); spec.loader.exec_module(b)

def fixture():
    return {'format':'AstraForgeScene','version':1,'name':'test','environment':{'map':2,'sunAzimuth':42,'sunElevation':52},
      'objects':[{'id':'cube1','name':'glass','shape':0,'material':1,'position':[1,2,3],'rotation':[0,45,0],'scale':[1,2,1],'visible':True}]}

class BuildSceneTests(unittest.TestCase):
    def test_valid_and_codegen(self):
        p=fixture(); b.validate(p)
        self.assertIn('ASTRA_PROJECT_COUNT=1',b.cpp_header(p))
        self.assertIn('1.0000000f,2.0000000f,3.0000000f',b.cpp_header(p))
        self.assertIn('createByPresetIndex(1)',b.java_bootstrap(p))
        self.assertIn('e.loadMap(2)',b.java_bootstrap(p))
    def test_invalid(self):
        for change in (lambda p:p.update(version=True), lambda p:p['objects'][0].update(shape=99),
                       lambda p:p['objects'][0].update(position=[float('nan'),0,0]),
                       lambda p:p['objects'][0].update(id='x; malicious')):
            p=fixture();change(p)
            with self.assertRaises(ValueError): b.validate(p)
    def test_reject_unsupported_components(self):
        p=fixture();p['version']=2;p['objects'][0]['components']=[{'type':'RigidBody'}]
        with self.assertRaisesRegex(ValueError,'does not yet support'): b.validate(p)
        p=fixture();p['version']=2;p['objects'][0]['parentId']='other'
        with self.assertRaisesRegex(ValueError,'does not yet support'): b.validate(p)
        p=fixture();p['version']=2;p['objects'][0]['components']=[];p['objects'][0]['parentId']=None;b.validate(p)
    def test_v3_asset_rejection(self):
        p=fixture();p['version']=4;p['assets']=[];b.validate(p)
        p['assets']=[{'id':'mesh','format':'obj','source':'data'}]
        with self.assertRaisesRegex(ValueError,'imported models'): b.validate(p)
        p['assets']=[];p['objects'][0]['assetId']='mesh'
        with self.assertRaisesRegex(ValueError,'imported models'): b.validate(p)
    def test_v4_animation_rejected(self):
        p=fixture();p['version']=4;p['objects'][0]['components']=[{'type':'TransformAnimation'}]
        with self.assertRaisesRegex(ValueError,'does not yet support'): b.validate(p)
    def test_empty(self):
        p=fixture();p['objects']=[];b.validate(p)
        self.assertIn('ASTRA_PROJECT_COUNT=0',b.cpp_header(p))

if __name__=='__main__': unittest.main()
