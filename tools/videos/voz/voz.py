"""The narrating voice of the demo videos: a small local server that turns an English line into a
WAV with Kokoro-82M and says how long it lasts. grabar.ts asks for each line; a line already said
(same voice, speed and text) is read back from the cache.

  python voz.py <cache dir> [port]     POST /tts {"text": "..."} -> {"file": "<key>.wav", "seconds": 3.2}
"""
import hashlib
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import soundfile as sf
from kokoro import KPipeline

VOICE = os.environ.get("VIDEOS_VOZ", "af_heart")
SPEED = float(os.environ.get("VIDEOS_VOZ_VELOCIDAD", "1.0"))
CACHE = sys.argv[1]
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8390
RATE = 24000
os.makedirs(CACHE, exist_ok=True)
pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")


def say(text: str) -> dict:
    key = hashlib.sha256(f"{VOICE}|{SPEED}|{text}".encode()).hexdigest()[:20]
    path = os.path.join(CACHE, f"{key}.wav")
    if not os.path.exists(path):
        audio = np.concatenate([a for _, _, a in pipeline(text, voice=VOICE, speed=SPEED)])
        sf.write(path + ".tmp.wav", audio, RATE)
        os.replace(path + ".tmp.wav", path)
    return {"file": f"{key}.wav", "seconds": sf.info(path).duration}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self._reply(200, {"ok": True, "voice": VOICE})

    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
            self._reply(200, say(str(body["text"])))
        except Exception as e:  # a bad line must not stop the server
            self._reply(400, {"error": str(e)})

    def _reply(self, status: int, data: dict):
        out = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *args):
        pass


say("Ready.")  # loads the model before the first request
print(f"voz: {VOICE} at {SPEED}x on 127.0.0.1:{PORT}", flush=True)
HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
