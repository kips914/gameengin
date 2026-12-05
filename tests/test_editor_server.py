"""Local editor build protocol; NDK compiler shims are never executed."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import http.server
import http.client

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('editor_server',ROOT/'tools/editor_server.py')
server_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(server_module)

class EditorServerTests(unittest.TestCase):
    def test_head_and_malformed_requests_follow_security_policy(self):
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),server_module.Handler)
        previous_port=server_module.PORT;server_module.PORT=server.server_address[1]
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        host='127.0.0.1:%d'%server_module.PORT
        def request(method,path,headers=None,body=None):
            conn=http.client.HTTPConnection('127.0.0.1',server_module.PORT,timeout=5)
            try:
                conn.request(method,path,body=body,headers=headers or {})
                response=conn.getresponse();response.read();return response.status
            finally:conn.close()
        try:
            self.assertEqual(request('HEAD','/visual-editor/index.html'),200)
            self.assertEqual(request('HEAD','/.git/config'),404)
            self.assertEqual(request('HEAD','/api/editor-build'),404)
            self.assertEqual(request('HEAD','/visual-editor/index.html',{'Host':'attacker.invalid'}),403)
            self.assertEqual(request('GET','/.git/config'),404)
            headers={'Origin':'http://['+host,'X-Astra-Token':server_module.TOKEN}
            self.assertEqual(request('POST','/api/editor-build/exe',headers,b'{}'),403)
            headers={'Origin':'http://'+host,'X-Astra-Token':'\u00e9'}
            self.assertEqual(request('POST','/api/editor-build/exe',headers,b'{}'),403)
            headers={'Origin':'http://'+host,'X-Astra-Token':server_module.TOKEN}
            self.assertEqual(request('POST','/api/editor-build/exe',headers,b'['*2000+b']'*2000),400)
        finally:
            server.shutdown();thread.join();server.server_close();server_module.PORT=previous_port

    def test_ndk_detection_and_build_dispatch(self):
        with tempfile.TemporaryDirectory(prefix='af-editor-server-') as d:
            temp=Path(d);ndk=temp/'ndk';bin_dir=ndk/'toolchains/llvm/prebuilt/linux-x86_64/bin';bin_dir.mkdir(parents=True)
            server=http.server.ThreadingHTTPServer(('127.0.0.1',0),server_module.Handler)
            server_module.PORT=server.server_address[1]
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            base='http://127.0.0.1:%s'%server_module.PORT
            scene={'format':'AstraForgeScene','version':5,'name':'test','environment':{'map':0,'sunAzimuth':42,'sunElevation':52},
              'objects':[{'id':'a','name':'a','shape':1,'material':0,'position':[0,1,0],'rotation':[0,0,0],'scale':[1,1,1],'visible':True,'components':[{'type':'RigidBody','mode':'dynamic','mass':1,'restitution':0,'friction':0}]}]}
            commands=[]
            def fake_build(cmd,**kwargs):
                commands.append(cmd);Path(cmd[cmd.index('--out')+1]).write_bytes(b'test-apk')
                return type('Result',(),{'returncode':0,'stdout':b''})()
            def get_info():
                with urlopen(base+'/api/editor-build') as r:return json.load(r)
            def build(data,token):
                req=Request(base+'/api/editor-build/apk',json.dumps(data).encode(),headers={'Origin':base,'X-Astra-Token':token,'Content-Type':'application/json'},method='POST')
                with urlopen(req) as r:return r.read()
            try:
                with patch.dict(os.environ,{'ANDROID_NDK_HOME':str(ndk),'ANDROID_NDK_ROOT':''}),patch.object(server_module.platform,'system',return_value='Linux'),patch.object(server_module.subprocess,'run',side_effect=fake_build),patch.object(server_module.Path,'home',return_value=temp):
                    info=get_info();self.assertFalse(info['apkNativeCore'])
                    # Reject ambiguous input before dispatch, including fields
                    # unknown to the current schema; do not start the builder.
                    bad_payloads=[
                        ((ROOT/'examples/invalid_duplicate_keys_scene.json').read_bytes(),b'Duplicate JSON key'),
                        (b'{"metadata":{"a":1,"\\u0061":2}}',b'Duplicate JSON key'),
                        (b'['*129+b'0'+b']'*129,b'JSON nesting exceeds'),
                        (b'{"metadata":NaN}',b'Invalid JSON constant'),
                        (b'\xff',b'Invalid project')]
                    for payload,expected in bad_payloads:
                        req=Request(base+'/api/editor-build/exe',payload,headers={'Origin':base,'X-Astra-Token':info['token'],'Content-Type':'application/json'},method='POST')
                        with self.assertRaises(HTTPError) as bad:urlopen(req)
                        self.assertEqual(bad.exception.code,400);self.assertIn(expected,bad.exception.read());self.assertEqual(commands,[])
                    with self.assertRaises(HTTPError) as err:build(scene,info['token'])
                    self.assertEqual(err.exception.code,400);self.assertIn(b'Android NDK',err.exception.read());self.assertEqual(commands,[])
                    script=json.loads((ROOT/'examples/native_script_scene.json').read_text())
                    req=Request(base+'/api/editor-build/apk',json.dumps(script).encode(),headers={'Origin':base,'X-Astra-Token':info['token'],'Content-Type':'application/json','X-Astra-Allow-Scripts':'yes'},method='POST')
                    with self.assertRaises(HTTPError) as err:urlopen(req)
                    self.assertEqual(err.exception.code,400);self.assertIn(b'Android NDK',err.exception.read());self.assertEqual(commands,[])
                    for target in ('aarch64-linux-android24','armv7a-linux-androideabi24','x86_64-linux-android24','i686-linux-android24'):
                        tool=bin_dir/(target+'-clang++');tool.write_text('#!/bin/sh\nexit 1\n');tool.chmod(0o755)
                    info=get_info();self.assertTrue(info['apkNativeCore'])
                    self.assertEqual(build(scene,info['token']),b'test-apk');self.assertIn('--native-core',commands[-1])
                    with server_module.LOCK: pass  # wait for handler cleanup after response
                    scene['objects'][0]['components']=[]
                    self.assertEqual(build(scene,info['token']),b'test-apk');self.assertNotIn('--native-core',commands[-1])
                    script=json.loads((ROOT/'examples/native_script_scene.json').read_text())
                    def script_request(target,consent=False):
                        headers={'Origin':base,'X-Astra-Token':info['token'],'Content-Type':'application/json'}
                        if consent:headers['X-Astra-Allow-Scripts']='yes'
                        req=Request(base+'/api/editor-build/'+target,json.dumps(script).encode(),headers=headers,method='POST')
                        with urlopen(req) as response:return response.read()
                    with server_module.LOCK: pass
                    with self.assertRaises(HTTPError) as err:script_request('exe')
                    self.assertEqual(err.exception.code,400);self.assertIn(b'consent',err.exception.read())
                    with self.assertRaises(HTTPError) as err:script_request('apk')
                    self.assertEqual(err.exception.code,400);self.assertIn(b'consent',err.exception.read())
                    self.assertEqual(script_request('apk',True),b'test-apk')
                    self.assertIn('--allow-scripts',commands[-1]);self.assertIn('--native-core',commands[-1]);self.assertIn('--native-script-core',commands[-1])
                    with server_module.LOCK: pass
                    self.assertEqual(script_request('exe',True),b'test-apk');self.assertIn('--allow-scripts',commands[-1])
                    with server_module.LOCK: pass
                    # The actual editor emits indented JSON, over the old 4 MiB limit
                    # for a valid fully animated scene.
                    from test_animation_packaging import maximum_project
                    big=maximum_project();payload=json.dumps(big,indent=2).encode()
                    self.assertGreater(len(payload),4*1024*1024)
                    with server_module.LOCK: pass
                    req=Request(base+'/api/editor-build/apk',payload,headers={'Origin':base,'X-Astra-Token':info['token'],'Content-Type':'application/json'},method='POST')
                    with urlopen(req,timeout=30) as response:self.assertEqual(response.read(),b'test-apk')
                    with server_module.LOCK: pass
                    conn=http.client.HTTPConnection('127.0.0.1',server_module.PORT,timeout=5)
                    conn.putrequest('POST','/api/editor-build/apk')
                    conn.putheader('Origin',base);conn.putheader('X-Astra-Token',info['token'])
                    conn.putheader('Content-Length',str(server_module.MAX_BUILD_REQUEST_BYTES+1));conn.endheaders()
                    self.assertEqual(conn.getresponse().status,413);conn.close()
                    with self.assertRaises(HTTPError) as err:build(scene,'bad-token')
                    self.assertEqual(err.exception.code,403)
            finally:
                server.shutdown();thread.join();server.server_close()
