#!/usr/bin/env python3
"""
Static HTTP Server for AstraForge 3D Studio & Artifact Downloads.
Binds to 0.0.0.0 so Arena Live Preview works seamlessly across any proxy host/origin.
"""
import http.server
import mimetypes
import os
import socketserver
import sys

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/vnd.android.package-archive", ".apk")
mimetypes.add_type("application/zip", ".zip")


class AstraHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path in ("/", "/index.html"):
            self.send_response(302)
            self.send_header("Location", "/visual-editor/index.html" if os.environ.get("ASTRA_EDITOR_START") == "1" else "/studio/index.html")
            self.end_headers()
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stdout.write("%s - %s\n" % (self.address_string(), fmt % args))
        sys.stdout.flush()


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    os.chdir(root)
    with ReusableTCPServer(("0.0.0.0", port), AstraHandler) as httpd:
        print(f"AstraForge 3D listening on port {port}", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
