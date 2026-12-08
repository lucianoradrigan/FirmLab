import html
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/':
            self.send_error(404)
            return
        state, value, identity = 'NO DATA', '-', '-'
        try:
            with sqlite3.connect('file:telemetry.db?mode=ro',
                                 uri=True, timeout=1) as db:
                row = db.execute('SELECT node,boot,seq,value,rx_ns '
                    'FROM samples ORDER BY rx_ns DESC LIMIT 1').fetchone()
            if row:
                node, boot, seq, v, rx = row
                age = (time.time_ns()-rx)/1e9
                state = 'LIVE' if 0 <= age <= 5 else 'STALE / CLOCK CHECK'
                value, identity = str(v), f'{node}/{boot}/{seq}'
        except sqlite3.Error:
            state = 'STORAGE UNAVAILABLE'
        page = ('<!doctype html><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width">'
                '<meta http-equiv="refresh" content="2">'
                '<title>Local telemetry</title><h1>Gateway HMI</h1>'
                f'<h2>{html.escape(state)}</h2>'
                f'<p>Value: {html.escape(value)}</p>'
                f'<p>Event: {html.escape(identity)}</p>'
                '<p>Threshold: 5 seconds since reception</p>')
        body = page.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__ == '__main__':
    HTTPServer(('127.0.0.1',8080),Handler).serve_forever()
