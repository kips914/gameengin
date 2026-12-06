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
        self.assertIn('1.0f,2.0f,3.0f,1.0f',b.cpp_header(p))
        self.assertIn('createByPresetIndex(1)',b.java_bootstrap(p))
        self.assertIn('e.loadMap(2)',b.java_bootstrap(p))
    def test_v7_camera_codegen_and_validation(self):
        import copy, math, subprocess
        path=Path(__file__).resolve().parent.parent/'examples/editor_game_camera_scene.json'
        scene=json.loads(path.read_text(encoding='utf8')); camera=scene['objects'][1]
        scene['objects'][0].update(position=[4,-3,2],rotation=[35,20,-15],scale=[2,3,4])
        camera.update(parentId='cube',position=[1,2,3],rotation=[-30,45,10])
        b.validate(scene); pose=b.camera_pose(scene)
        script="""import fs from 'node:fs';import {projectCameraPose} from './engine/web/editor/gameCamera.js';let p=projectCameraPose(JSON.parse(fs.readFileSync(0,'utf8')));console.log(JSON.stringify(p));"""
        js=json.loads(subprocess.run(['node','--experimental-default-type=module','-e',script],input=json.dumps(scene),capture_output=True,text=True,check=True,cwd=Path(b.ROOT)).stdout)
        position=[js['target'][i]+[math.cos(js['pitch'])*math.sin(js['yaw']),math.sin(js['pitch']),math.cos(js['pitch'])*math.cos(js['yaw'])][i] for i in range(3)]
        for actual,expected in zip(pose[:3],position): self.assertAlmostEqual(actual,expected,places=4)
        for axis,(actual,expected) in enumerate(zip(pose[3:6],js['target'])):
            # Same view direction, target is intentionally 1024 times farther away.
            self.assertAlmostEqual((pose[axis]-actual)/1024,position[axis]-expected,places=5)
        self.assertEqual(pose[6],48)
        header=b.cpp_header(scene);java=b.java_bootstrap(scene)
        self.assertIn('ASTRA_PROJECT_HAS_CAMERA=true',header)
        self.assertIn('e.camera.setProjectView(',java)
        self.assertIn('a1.visible=false;',java)
        invalid=copy.deepcopy(scene);invalid['version']=6
        with self.assertRaises(ValueError):b.validate(invalid)
        invalid=copy.deepcopy(scene);invalid['objects'].append(dict(copy.deepcopy(camera),id='camera2'))
        with self.assertRaisesRegex(ValueError,'one camera'):b.validate(invalid)
        for fov in [None, True, 24, 101, float('nan')]:
            invalid=copy.deepcopy(scene);invalid['objects'][1]['components'][0]['fov']=fov
            with self.assertRaises(ValueError):b.validate(invalid)
        invalid=copy.deepcopy(scene);invalid['assets']=[{'id':'m','name':'m','format':'obj','source':'v 0 0 0'}];invalid['objects'][1]['assetId']='m'
        with self.assertRaisesRegex(ValueError,'without a model'):b.validate(invalid,check_meshes=False)
        invalid=copy.deepcopy(scene);invalid['objects'][0]['scale']=[100,100,100];invalid['objects'][1]['position']=[1000,1000,1000];invalid['objects'][0]['position']=[1000,1000,1000]
        with self.assertRaisesRegex(ValueError,'position exceeds'):b.validate(invalid)
        scene['objects']=[o for o in scene['objects'] if not b.component(o,'Camera')]
        b.validate(scene);self.assertIn('ASTRA_PROJECT_HAS_CAMERA=false',b.cpp_header(scene));self.assertNotIn('setProjectView',b.java_bootstrap(scene))

    def test_cli_rejects_oversized_project_before_reading(self):
        import subprocess, sys, tempfile
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'oversize.json'
            with path.open('wb') as f: f.truncate(b.MAX_PROJECT_BYTES+1)
            result=subprocess.run([sys.executable,str(Path(b.__file__)) ,str(path),'--target','apk','--out',str(Path(d)/'out.apk')],capture_output=True,text=True)
            self.assertNotEqual(result.returncode,0)
            self.assertIn('Project exceeds 16 MiB',result.stderr)

    def test_script_core_requires_explicit_native_apk(self):
        with self.assertRaisesRegex(ValueError,'--native-script-core'):
            b.build(fixture(),'apk','/tmp/no-script-core.apk',native_script=True)
        with self.assertRaisesRegex(ValueError,'--native-core'):
            b.build(fixture(),'exe','/tmp/no-script-core.exe',native_core=True,native_script=True)

    def test_script_bridge_example_scene(self):
        scene=json.loads((Path(__file__).resolve().parent.parent/'examples/script_bridge_scene.json').read_text(encoding='utf8'))
        b.validate(scene)
        self.assertIn('ASTRA_PROJECT_SCRIPT_COUNT=2',b.cpp_header(scene))
        self.assertIn('setProjectScriptScene',b.java_bootstrap(scene,True,native_script=True))
        self.assertTrue(b.script_bytes(scene).startswith(b'ASF1'))

    def test_scene_scripts(self):
        import copy
        p=json.loads((Path(__file__).resolve().parent.parent/'examples/native_script_scene.json').read_text())
        b.validate(p)
        header=b.cpp_header(p)
        self.assertIn('ASTRA_PROJECT_SCRIPT_COUNT=1',header)
        self.assertIn('ASTRA_PROJECT_SCRIPTS[]',header)
        self.assertNotIn(p['objects'][0]['components'][0]['source'],header)
        with self.assertRaisesRegex(ValueError,'--allow-scripts'): b.build(p,'exe','/tmp/no-consent.exe')
        with self.assertRaisesRegex(ValueError,'--native-core'): b.build(p,'apk','/tmp/no-script.apk',allow_scripts=True)
        with self.assertRaisesRegex(ValueError,'--native-script-core'): b.build(p,'apk','/tmp/no-script.apk',native_core=True,allow_scripts=True)
        with self.assertRaisesRegex(ValueError,'--native-core'): b.java_bootstrap(p)
        self.assertIn('setProjectScriptScene',b.java_bootstrap(p,True,native_script=True))
        self.assertTrue(b.script_bytes(p).startswith(b'ASF1'))
        for source in ('', '\0', '\ud800', '😄'*16385):
            invalid=copy.deepcopy(p);invalid['objects'][0]['components'][0]['source']=source
            with self.assertRaises(ValueError): b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['version']=5
        with self.assertRaises(ValueError):b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['objects'][0]['components'].append(invalid['objects'][1]['components'][0])
        with self.assertRaises(ValueError):b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['objects'][1]['components']=[{'type':'RigidBody','mode':'static','mass':1,'restitution':0,'friction':0}];invalid['objects'][1]['parentId']=None
        b.validate(invalid)
        self.assertIn('new boolean[]{false,true},new boolean[]{false,false}', b.java_bootstrap(invalid,True,native_script=True))
        invalid=copy.deepcopy(p);obj=invalid['objects'][0];invalid['objects']=[dict(obj,id='s'+str(i)) for i in range(17)]
        with self.assertRaisesRegex(ValueError,'limit'):b.validate(invalid)
        invalid=copy.deepcopy(p);obj=invalid['objects'][0];invalid['objects']=[dict(obj,id='s'+str(i),components=[{'type':'Script','source':' '*65536}]) for i in range(5)]
        with self.assertRaisesRegex(ValueError,'limit'):b.validate(invalid)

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
        with self.assertRaisesRegex(ValueError,'Parent ID'): b.validate(p)
        p=fixture();p['version']=2;p['objects'][0]['components']=[];p['objects'][0]['parentId']=None;b.validate(p)
    def test_experimental_sphere_physics_validation(self):
        import copy
        p=fixture();o=p['objects'][0];o.update(shape=1,scale=[1,1,1],parentId=None,components=[{'type':'RigidBody','mode':'dynamic','mass':1,'restitution':.2,'friction':.5}]);p['version']=5
        b.validate(p);header=b.cpp_header(p);self.assertIn('ASTRA_PHYSICS_COUNT=1, ASTRA_PHYSICS_STATIC_COUNT=1',header)
        self.assertIn('ASTRA_PHYSICS_STATIC_ENTITIES[] = {-1}',header)
        mixed=json.loads((Path(__file__).resolve().parent.parent/'examples/native_script_physics_scene.json').read_text())
        b.validate(mixed);self.assertIn('ASTRA_PHYSICS_STATIC_ENTITIES[] = {3,-1}',b.cpp_header(mixed))
        self.assertIn('new Entity[]{a3}',b.java_bootstrap(mixed,True,native_script=True))
        self.assertIn('installProjectSpherePhysics',b.java_bootstrap(p,True))
        with self.assertRaisesRegex(ValueError,'--native-core'):b.java_bootstrap(p,False)
        with self.assertRaisesRegex(ValueError,'--native-core'):b.build(p,'apk','/tmp/should-not-be-created.apk')
        for update in ({'shape':0},{'scale':[1,2,1]},{'parentId':'other'},{'assetId':'missing'}):
            invalid=copy.deepcopy(p);invalid['objects'][0].update(update)
            with self.assertRaises(ValueError):b.validate(invalid)
        for field,value in [('mode','bad'),('mass',0),('restitution',2),('friction',float('nan'))]:
            invalid=copy.deepcopy(p);invalid['objects'][0]['components'][0][field]=value
            with self.assertRaises(ValueError):b.validate(invalid)
        child=copy.deepcopy(o);child.update(id='child',parentId=o['id'],components=[]);invalid=copy.deepcopy(p);invalid['objects'].append(child)
        with self.assertRaisesRegex(ValueError,'cannot have children'):b.validate(invalid)
        for shape in (0,1,4):
            static=copy.deepcopy(p);static['objects'][0]['shape']=shape;static['objects'][0]['components'][0]['mode']='static';b.validate(static)
        for shape in (2,3,5):
            static=copy.deepcopy(p);static['objects'][0]['shape']=shape;static['objects'][0]['components'][0]['mode']='static'
            with self.assertRaisesRegex(ValueError,'dynamic spheres'):b.validate(static)
        invalid=copy.deepcopy(p);invalid['objects']=[dict(copy.deepcopy(o),id='n'+str(i)) for i in range(129)]
        with self.assertRaisesRegex(ValueError,'128 dynamic spheres'):b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['objects']=[dict(copy.deepcopy(o),id='n'+str(i),components=[{'type':'RigidBody','mode':'static','mass':1,'restitution':0,'friction':0}]) for i in range(128)]
        with self.assertRaisesRegex(ValueError,'127 static colliders'):b.validate(invalid)

    def test_obj_asset_validation_and_codegen(self):
        import copy, struct
        p=fixture();p['version']=4
        p['assets']=[{'id':'mesh','name':'triangle','format':'obj','source':'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3'}]
        p['objects'][0]['assetId']='mesh';b.validate(p)
        meshes=b.prepare_project_meshes(p);self.assertEqual(len(meshes[0]['vertices']),24);self.assertEqual(len(meshes[0]['indices']),3)
        blob=b.mesh_bytes(meshes[0]);self.assertEqual(struct.unpack('>4sII',blob[:12]),(b'AFM1',3,3))
        self.assertIn('ASTRA_PROJECT_MESH_COUNT=1',b.cpp_header(p,meshes));self.assertIn('a0.projectMesh=meshes[0]',b.java_bootstrap(p))
        invalid=copy.deepcopy(p);invalid['assets'][0]['source']='invalid';
        with self.assertRaisesRegex(ValueError,'Model conversion failed'): b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['objects'][0]['assetId']='other'
        with self.assertRaisesRegex(ValueError,'asset ID'): b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['assets'].append(copy.deepcopy(invalid['assets'][0]))
        with self.assertRaisesRegex(ValueError,'asset ID'): b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['version']=2
        with self.assertRaisesRegex(ValueError,'version'): b.validate(invalid)
        invalid=copy.deepcopy(p);invalid['version']=5;invalid['assets'][0]['gltfMaterial']={}
        with self.assertRaisesRegex(ValueError,'Model conversion failed'): b.validate(invalid)
        p['version']=5;b.validate(p)
    def test_v4_animation_validation(self):
        def key(t): return {'time':t,'position':[0,0,0],'rotation':[0,0,0],'scale':[1,1,1]}
        p=fixture();p['version']=4;p['objects'][0]['components']=[{'type':'TransformAnimation','duration':2,'loop':True,'keys':[key(0),key(2)]}]
        b.validate(p);self.assertIn('ASTRA_PROJECT_ANIM=true',b.cpp_header(p));self.assertIn('new ProjectAnimation(nodes, false)',b.java_bootstrap(p));self.assertIn('new ProjectAnimation(nodes, true)',b.java_bootstrap(p, True))
        p['objects'][0]['components'][0]['keys'][1]['time']=1
        with self.assertRaisesRegex(ValueError,'end at duration'):b.validate(p)
        p['objects'][0]['components'][0]['keys'][1]['time']=0
        with self.assertRaisesRegex(ValueError,'increase'):b.validate(p)
        p['version']=3
        with self.assertRaisesRegex(ValueError,'does not yet support'):b.validate(p)
    def test_animation_bounds_and_close_key_times(self):
        import copy
        p=fixture();p['version']=4
        key=lambda t,scale: {'time':t,'position':[0,0,0],'rotation':[0,0,0],'scale':[scale]*3}
        clip={'type':'TransformAnimation','duration':1,'loop':False,'keys':[key(0,1),key(0.5,1),key(0.50000000001,1),key(1,1)]}
        p['objects'][0]['components']=[clip]
        b.validate(p)
        import struct
        self.assertIn(struct.pack('>d',0.50000000001),b.animation_bytes(p))
        self.assertIn('0.50000000001',b.cpp_header(p))
        p['objects']=[]
        for i in range(5):
            o=copy.deepcopy(fixture()['objects'][0]);o.update(id='a'+str(i),parentId=('a'+str(i-1) if i else None),scale=[1]*3,components=[copy.deepcopy(clip)])
            o['components'][0]['keys']=[key(0,100),key(1,100)]
            p['objects'].append(o)
        with self.assertRaisesRegex(ValueError,'Animated hierarchy'):b.validate(p)

    def test_hierarchy_world_matrix_and_visibility(self):
        import copy
        p=fixture();p['version']=4
        parent=p['objects'][0];parent.update(id='parent',position=[2,0,0],rotation=[0,90,0],scale=[2,1,3],visible=False)
        child=copy.deepcopy(parent);child.update(id='child',parentId='parent',position=[1,0,0],rotation=[0,0,30],scale=[1,1,1],visible=True)
        p['objects']=[child,parent]  # deliberately child before parent
        b.validate(p); world,visible=b.flatten_scene(p)[0]
        self.assertAlmostEqual(world[12],2);self.assertAlmostEqual(world[14],-2);self.assertFalse(visible)
        self.assertIn('setStaticProjectMatrix',b.java_bootstrap(p));self.assertIn('model[16]',b.cpp_header(p))
        parent['parentId']='child'
        with self.assertRaisesRegex(ValueError,'Cycle'):b.validate(p)
    def test_reject_extreme_hierarchy(self):
        import copy
        p=fixture();p['version']=4;p['objects']=[]
        for i in range(8):
            o=copy.deepcopy(fixture()['objects'][0]);o.update(id='n'+str(i),parentId=('n'+str(i-1) if i else None),scale=[100,100,100]);p['objects'].append(o)
        with self.assertRaisesRegex(ValueError,'outside native limits'):b.validate(p)
    def test_empty(self):
        p=fixture();p['objects']=[];b.validate(p)
        self.assertIn('ASTRA_PROJECT_COUNT=0',b.cpp_header(p))

if __name__=='__main__': unittest.main()
