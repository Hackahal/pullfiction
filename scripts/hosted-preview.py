#!/usr/bin/env python3
"""Serve one verified private Forever pack to the local release preview."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import shutil

from hosted_assets import audit, json_bytes
from forever_templates import creature_templates


def preview(pack, port, editor_port, install=None):
    pack = pack.resolve()
    if not pack.is_relative_to(Path(__file__).resolve().parents[1]/'.agent'):
        raise ValueError('Use a prepared local asset directory below .agent')
    report = audit(pack)
    manifest = json.loads((pack/'manifest.json').read_bytes())
    if (manifest.get('status') != 'ready' or manifest['build']['product'] != 'wowf'
            or manifest['revision'] != report['revision']):
        raise ValueError('A verified Forever pack is required')
    origin = f'http://127.0.0.1:{editor_port}'

    class Preview(BaseHTTPRequestHandler):
        def send_resource(self, stream, mime, size):
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(size))
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Cache-Control', 'private, no-store')
            self.end_headers()
            try:
                shutil.copyfileobj(stream, self.wfile)
            except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                pass

        def do_GET(self):
            if self.headers.get('Host') != f'127.0.0.1:{port}' or self.headers.get('Origin') != origin:
                self.send_error(403)
                return
            match = re.fullmatch(r'/wowf/chunks/([a-f0-9]{64})\.bin\.gz', self.path)
            if self.path == '/wowf/creature-templates.json':
                document = creature_templates(install, manifest['build'])
                if document is None:
                    self.send_error(404)
                    return
                body = json_bytes(document)
                self.send_resource(BytesIO(body), 'application/json', len(body))
                return
            if self.path == '/wowf/manifest.json':
                path, mime = pack/'manifest.json', 'application/json'
            elif match and match[1] in manifest['chunks']:
                path, mime = pack/'chunks'/(match[1]+'.bin.gz'), 'application/octet-stream'
            else:
                self.send_error(404)
                return
            if path.resolve() != path or not path.is_file():
                self.send_error(404)
                return
            with path.open('rb') as stream:
                self.send_resource(stream, mime, path.stat().st_size)

    with ThreadingHTTPServer(('127.0.0.1', port), Preview) as server:
        print(f"Serving {report['files']} Forever resources to {origin}", flush=True)
        server.serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pack', type=Path)
    parser.add_argument('--port', type=int, default=8097)
    parser.add_argument('--editor-port', type=int, default=8096)
    parser.add_argument('--install', type=Path, help='Optional local World of Warcraft installation root')
    args = parser.parse_args()
    preview(args.pack, args.port, args.editor_port, args.install)
