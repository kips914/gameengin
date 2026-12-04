#!/usr/bin/env python3
"""Opt-in local editor server with native scene builds. Binds ONLY to 127.0.0.1."""
import http.server
import json
import os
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

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT),**kw)
    def allowed_host(self):
        return self.headers.get('Host','') in (f'127.0.0.1:{PORT}',f'localhost:{PORT}')
    def same_origin(self):
        origin=self.headers.get('Origin','')
        parsed=urlsplit(origin)
        return parsed.scheme=='http' and parsed.netloc==self.headers.get('Host') and self.allowed_host()
    def do_GET(self):
        if not self.allowed_host(): return self.send_error(403)
        if self.path=='/':
            self.send_response(302); self.send_header('Location','/visual-editor/index.html'); self.end_headers(); return
        if self.path=='/api/editor-build':
            data=json.dumps({'token':TOKEN,'targets':['exe','apk']}).encode()
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data); return
        path=Path(self.translate_path(urlsplit(self.path).path)).resolve()
        if self.path.startswith('/api/') or ROOT not in (path, *path.parents) or '.git' in path.parts:
            return self.send_error(404)
        return super().do_GET()
    def do_POST(self):
        if self.path not in ('/api/editor-build/exe','/api/editor-build/apk'): return self.send_error(404)
        if not self.same_origin() or not secrets.compare_digest(self.headers.get('X-Astra-Token',''),TOKEN): return self.send_error(403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length<=0 or length>1048576: return self.send_error(413)
            project=self.rfile.read(length)
            data=json.loads(project)
            sys.path.insert(0,str(ROOT/'tools'))
            import build_scene
            build_scene.validate(data)
        except (ValueError,TypeError,json.JSONDecodeError): return self.send_error(400,'Invalid project')
        if not LOCK.acquire(blocking=False): return self.send_error(409,'Build already running')
        try:
            target=self.path.rsplit('/',1)[-1]
            with tempfile.TemporaryDirectory(prefix='astraforge-editor-') as temp:
                project_path=Path(temp)/'scene.json';project_path.write_bytes(project)
                out=Path(temp)/('Scene.'+target)
                command=[sys.executable,str(ROOT/'tools/build_scene.py'),str(project_path),'--target',target,'--out',str(out)]
                if target=='apk':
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
