"""Cross-entry-point guards for project JSON; no build tools required."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('build_scene_project_json',ROOT/'tools/build_scene.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

class ProjectJsonTests(unittest.TestCase):
    def test_duplicate_keys_and_escaping(self):
        invalid=[b'{"a":1,"a":2}', b'{"nested":[{"x":0,"x":1}]}',
                 b'{"a":1,"\\u0061":2}', b'{"__proto__":0,"__proto__":1}',
                 b'{"x\\n":1,"x\\u000A":2}',
                 '{"\\uD83D\\uDE00":1,"😀":2}'.encode('utf-8')]
        for raw in invalid:
            with self.subTest(raw=raw),self.assertRaisesRegex(ValueError,'Duplicate JSON key'):
                b.parse_project_json(raw)
        good={'a':'[{\\"a\\":1}]','nested':[{'a':1},{'a':2}],'different':{'a':3}}
        self.assertEqual(b.parse_project_json(json.dumps(good,ensure_ascii=False).encode()),good)
        with self.assertRaisesRegex(ValueError,'Duplicate JSON key.*map'):
            b.read_project_file(ROOT/'examples/invalid_duplicate_keys_scene.json')
        self.assertEqual(b.read_project_file(ROOT/'examples/legacy_v1_scene.json')['version'],1)

    def test_bounds_and_invalid_syntax(self):
        deep=lambda n: b'['*n+b'0'+b']'*n
        self.assertIsInstance(b.parse_project_json(deep(b.MAX_PROJECT_JSON_DEPTH)),list)
        with self.assertRaisesRegex(ValueError,'nesting'):b.parse_project_json(deep(b.MAX_PROJECT_JSON_DEPTH+1))
        many=lambda n: ('{'+','.join('"k%d":0'%i for i in range(n))+'}').encode()
        self.assertEqual(len(b.parse_project_json(many(b.MAX_PROJECT_JSON_KEYS))),b.MAX_PROJECT_JSON_KEYS)
        with self.assertRaisesRegex(ValueError,'Too many JSON keys'):b.parse_project_json(many(b.MAX_PROJECT_JSON_KEYS+1))
        for raw in (b'{"a":1,}',b'{"a":"unterminated}',b'\xff',b'{"x":NaN}',b'{"x":Infinity}',b'{"x":-Infinity}'):
            with self.subTest(raw=raw),self.assertRaises(ValueError):b.parse_project_json(raw)
        with self.assertRaisesRegex(ValueError,'16 MiB'):b.parse_project_json(b' '*(b.MAX_PROJECT_BYTES+1))
        with self.assertRaisesRegex(ValueError,'bytes'):b.parse_project_json('{}')

    def test_cli_rejection_does_not_build_or_touch_output(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);out=root/'game.exe';out.write_bytes(b'previous')
            scene=root/'broken.json';scene.write_bytes((ROOT/'examples/invalid_duplicate_keys_scene.json').read_bytes())
            result=subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(scene),'--target','exe','--out',str(out)],capture_output=True,text=True)
            self.assertNotEqual(result.returncode,0)
            self.assertIn('Duplicate JSON key',result.stderr)
            self.assertEqual(out.read_bytes(),b'previous')
            self.assertEqual(scene.read_bytes(),(ROOT/'examples/invalid_duplicate_keys_scene.json').read_bytes())

    def test_cli_refuses_output_aliases_of_project(self):
        import os
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);src=root/'project.json'
            original=(ROOT/'examples/legacy_v1_scene.json').read_bytes();src.write_bytes(original)
            symlink=root/'alias.exe';symlink.symlink_to(src)
            hardlink=root/'hardlink.exe';os.link(src,hardlink)
            for out in (src,symlink,hardlink):
                with self.subTest(out=out):
                    result=subprocess.run([sys.executable,str(ROOT/'tools/build_scene.py'),str(src),'--target','exe','--out',str(out)],capture_output=True,text=True)
                    self.assertNotEqual(result.returncode,0)
                    self.assertIn('Output must not overwrite the source project',result.stderr)
                    self.assertEqual(src.read_bytes(),original)

    def test_native_examples_remain_compatible(self):
        for name in ('legacy_v1_scene.json','native_animation_scene.json','native_mesh_scene.json','native_model_physics_scene.json','native_script_follow_scene.json'):
            with self.subTest(name=name):
                data=b.read_project_file(ROOT/'examples'/name)
                b.validate(data,check_meshes=False)
                self.assertIn(data['version'],range(1,7))

if __name__=='__main__':unittest.main()
