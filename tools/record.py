#!/usr/bin/env python3
"""A local page for recording letters and numbers with your own voice. Each recording goes straight into speech.js.
Run it and open http://localhost:8765. Needs ffmpeg; going back to the system voice also needs a Mac."""
import json, pathlib, tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

import make_speech as speech

PORT = 8765
HOSTS = {f'localhost:{PORT}', f'127.0.0.1:{PORT}'}
MAX_UPLOAD = 20_000_000
PAGE = pathlib.Path(__file__).with_name('record.html')
# How to say the names that differ from the plain symbol.
HINTS = {'Ó': 'u kreskowane', 'Ć': 'cie', 'Ń': 'eń', 'Ź': 'ziet', 'Ś': 'eś', 'Ż': 'żet', 'Ł': 'eł', 'Y': 'igrek'}
WEAK = 'ĄĘĆŃŹ'  # the ones the system voice reads badly


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def json(self, status, data):
        self.reply(status, json.dumps(data, ensure_ascii=False).encode(), 'application/json; charset=utf-8')

    def allowed(self):
        """Other websites must not reach this server through the browser."""
        origin = self.headers.get('Origin')
        if self.headers.get('Host') in HOSTS and (not origin or urlsplit(origin).netloc in HOSTS):
            return True
        self.json(403, {'error': 'Niedozwolony adres.'})
        return False

    def symbol(self):
        symbol = parse_qs(urlsplit(self.path).query).get('symbol', [''])[0]
        if urlsplit(self.path).path == '/clip' and symbol in speech.NAMES:
            return symbol
        self.json(404, {'error': 'Nie ma takiego znaku.'})
        return None

    def do_GET(self):
        if not self.allowed():
            return
        path = urlsplit(self.path).path
        if path == '/':
            self.reply(200, PAGE.read_bytes(), 'text/html; charset=utf-8')
        elif path == '/symbols':
            self.json(200, [{'symbol': s, 'kind': speech.prompt(s)[0], 'hint': HINTS.get(s, ''), 'weak': s in WEAK,
                             'recorded': speech.recording_path(s).exists()} for s in speech.NAMES])
        elif symbol := self.symbol():
            self.reply(200, speech.read()[symbol], 'audio/mpeg')

    def do_POST(self):
        symbol = self.allowed() and self.symbol()
        if not symbol:
            return
        size = int(self.headers.get('Content-Length') or 0)
        if not 0 < size <= MAX_UPLOAD:
            self.json(413, {'error': 'Nagranie jest puste albo za długie.'})
            return
        with tempfile.TemporaryDirectory() as folder:
            upload = pathlib.Path(folder) / 'upload'
            upload.write_bytes(self.rfile.read(size))
            try:
                raw = speech.decode(upload, '-af', 'highpass=f=80')
            except speech.subprocess.CalledProcessError as error:
                print(symbol, size, 'bytes, cannot decode:', error.stderr.decode(errors='replace').strip(), flush=True)
                self.json(422, {'error': 'Nie udało się odczytać nagrania z przeglądarki.'})
                return
        samples = speech.trim(raw)
        peak = max(map(abs, raw), default=0)
        print(f'{symbol}: {size} bytes, {len(raw) / speech.RATE:.2f} s, peak {peak:.5f}, kept {len(samples) / speech.RATE:.2f} s', flush=True)
        if len(samples) < speech.RATE // 4:
            self.json(422, {'error': 'Mikrofon wysyła samą ciszę. Wybierz inny z listy albo zezwól przeglądarce na mikrofon w ustawieniach systemu.'
                            if peak < 0.001 else 'Nie słychać całego słowa. Powiedz je głośniej i zakończ dopiero po chwili.'})
            return
        speech.RECORDINGS.mkdir(exist_ok=True)
        speech.recording_path(symbol).write_bytes(speech.encode(samples, '-c:a', 'pcm_f32le', '-f', 'wav'))
        self.install(symbol)

    def do_DELETE(self):
        symbol = self.allowed() and self.symbol()
        if symbol:
            speech.recording_path(symbol).unlink(missing_ok=True)
            self.install(symbol)

    def install(self, symbol):
        speech.write({**speech.read(), symbol: speech.clip(symbol)})
        self.json(200, {'recorded': speech.recording_path(symbol).exists()})

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    print(f'http://localhost:{PORT}', flush=True)
    try:
        HTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
