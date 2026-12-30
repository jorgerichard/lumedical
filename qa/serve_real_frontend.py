from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
class SPA(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(Path('build').resolve()),**kwargs)
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path='/index.html'
        super().do_GET()
    def log_message(self,*args): pass
ThreadingHTTPServer(('127.0.0.1',4173),SPA).serve_forever()
