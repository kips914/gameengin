#!/usr/bin/env python3
"""Opt-in local editor server with native scene builds. Binds ONLY to 127.0.0.1."""
import http.server
import json
import os
import platform
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import threading
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parent.parent
PORT=int(os.environ.get('PORT','8765'))
TOKEN=secrets.token_urlsafe(32)
LOCK=threading.Lock()
# Pretty-printed maximum animation scenes can exceed 8 MiB before mesh/texture data.
# Keep a hard transport limit while accommodating the validated editor schema.
MAX_BUILD_REQUEST_BYTES=16*1024*1024

def apk_native_core_available():
    """Check configured NDK compiler paths; actual compilation can still fail."""
    ndk=os.environ.get('ANDROID_NDK_HOME') or os.environ.get('ANDROID_NDK_ROOT')
    host={'Linux':'linux-x86_64','Darwin':'darwin-x86_64'}.get(platform.system())
    if not ndk or not host: return False
    bin_dir=Path(ndk)/'toolchains'/'llvm'/'prebuilt'/host/'bin'
    compilers=('aarch64-linux-android24','armv7a-linux-androideabi24','x86_64-linux-android24','i686-linux-android24')
    return all((bin_dir/(name+'-clang++')).is_file() and os.access(bin_dir/(name+'-clang++'),os.X_OK) for name in compilers)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT),**kw)
    def allowed_host(self):
        return self.headers.get('Host','') in (f'127.0.0.1:{PORT}',f'localhost:{PORT}')
    def same_origin(self):
        try: parsed=urlsplit(self.headers.get('Origin',''))
        except ValueError: return False
        return parsed.scheme=='http' and parsed.netloc==self.headers.get('Host') and self.allowed_host()
    def safe_static_path(self):
        path=Path(self.translate_path(urlsplit(self.path).path)).resolve()
        return not self.path.startswith('/api/') and ROOT in (path, *path.parents) and '.git' not in path.parts
    def do_HEAD(self):
        # The base class bypasses do_GET; apply the same host/path policy to HEAD.
        if not self.allowed_host(): return self.send_error(403)
        if not self.safe_static_path(): return self.send_error(404)
        return super().do_HEAD()
    def do_GET(self):
        if not self.allowed_host(): return self.send_error(403)
        if self.path=='/':
            self.send_response(302); self.send_header('Location','/visual-editor/index.html'); self.end_headers(); return
        if self.path=='/api/editor-build':
            data=json.dumps({'token':TOKEN,'targets':['exe','apk'],'apkNativeCore':apk_native_core_available()}).encode()
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data); return
        if not self.safe_static_path(): return self.send_error(404)
        return super().do_GET()
    def do_POST(self):
        if self.path not in ('/api/editor-build/exe','/api/editor-build/apk'): return self.send_error(404)
        token=self.headers.get('X-Astra-Token','')
        if not self.same_origin() or not token.isascii() or not secrets.compare_digest(token,TOKEN): return self.send_error(403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length<=0 or length>MAX_BUILD_REQUEST_BYTES: return self.send_error(413)
            project=self.rfile.read(length)
            sys.path.insert(0,str(ROOT/'tools'))
            import build_scene
            data=build_scene.parse_project_json(project)
            build_scene.validate(data)
            scripted=any(build_scene.component(o,'Script') for o in data['objects'])
            if scripted and self.headers.get('X-Astra-Allow-Scripts')!='yes': raise ValueError('Scripted scene requires explicit consent')
            requires_native=self.path.endswith('/apk') and (scripted or any(build_scene.component(o,'RigidBody') for o in data['objects']))
            if requires_native and not apk_native_core_available():
                raise ValueError('APK physics or scripts require Android NDK: configure ANDROID_NDK_HOME or ANDROID_NDK_ROOT before starting the editor server')
        except (ValueError,TypeError,RecursionError) as exc:
            message=('Invalid project: '+str(exc)[:500]).encode('utf-8','replace')
            self.send_response(400);self.send_header('Content-Type','text/plain; charset=utf-8');self.send_header('Content-Length',str(len(message)));self.end_headers();self.wfile.write(message);return
        if not LOCK.acquire(blocking=False): return self.send_error(409,'Build already running')
        try:
            target=self.path.rsplit('/',1)[-1]
            with tempfile.TemporaryDirectory(prefix='astraforge-editor-') as temp:
                project_path=Path(temp)/'scene.json';project_path.write_bytes(project)
                out=Path(temp)/('Scene.'+target)
                command=[sys.executable,str(ROOT/'tools/build_scene.py'),str(project_path),'--target',target,'--out',str(out)]
                if scripted: command.append('--allow-scripts')
                if target=='apk':
                    if requires_native: command.append('--native-core')
                    if scripted: command.append('--native-script-core')
                    key_dir=Path.home()/'.astraforge'; key_dir.mkdir(mode=0o700,exist_ok=True)
                    command+=['--debug-keystore',str(key_dir/'editor-debug.keystore')]
                result=subprocess.run(command,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=900)
                if result.returncode:
                    message=result.stdout[-16000:].decode('utf-8','replace').encode()
                    self.send_response(500); self.send_header('Content-Type','text/plain; charset=utf-8'); self.send_header('Content-Length',str(len(message)));self.end_headers();self.wfile.write(message);return
                blob=out.read_bytes()
                self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Disposition',f'attachment; filename="AstraForge-Scene.{target}"');self.send_header('Content-Length',str(len(blob)));self.end_headers();self.wfile.write(blob)
        except subprocess.TimeoutExpired: self.send_error(504,'Build timed out')
        except OSError as exc: self.send_error(500,str(exc))
        finally: LOCK.release()

if __name__=='__main__':
    server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    print(f'Editor: http://127.0.0.1:{PORT}/ (local only; Ctrl+C to stop)',flush=True)
    server.serve_forever()
