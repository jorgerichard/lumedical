"""Loopback-only demo API and SPA server. No patient records or external connections."""
import base64, json, threading, time
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler, BaseHTTPRequestHandler

class Web(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path('build').resolve()), **kwargs)
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = '/index.html'
        super().do_GET()
    def log_message(self, *args): pass

class API(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def reply(self, status, data=None):
        payload = json.dumps(data).encode() if data is not None else b''
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin', 'http://127.0.0.1:4173')
        self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers','Content-Type, Authorization')
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def do_OPTIONS(self): self.reply(204)
    def do_GET(self):
        self.reply(200, [] if self.path != '/api/auth/profile' else {'user':user})
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get('Content-Length',0))) or b'{}')
        if self.path != '/api/auth/login' or body.get('email') != 'qa@example.invalid' or body.get('password') != 'synthetic-lab-only':
            self.reply(400, {'mensaje':'Credenciales de prueba inválidas'})
            return
        payload = base64.b64encode(json.dumps({'exp':int(time.time())+3600}).encode()).decode()
        self.reply(200, {'token':'lab.'+payload+'.synthetic', 'user':user})
user = {'id':99901,'firstName':'QA','lastName':'Ficticio','email':'qa@example.invalid','role':'admin'}
server=ThreadingHTTPServer(('127.0.0.1',3002), API)
threading.Thread(target=server.serve_forever,daemon=True).start()
ThreadingHTTPServer(('127.0.0.1',4173),Web).serve_forever()
