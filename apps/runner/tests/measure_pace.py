"""Mide el ritmo real de QEMU y Renode (C3.9): cuánto avanza millis() por segundo de reloj de pared.

    docker compose -f infra/compose.yaml run --rm --no-deps -T runner python3 -m tests.measure_pace

Dos programas por placa: uno que casi siempre espera (`delay`) y otro que nunca suelta la CPU. Cada
velocidad se mide durante 5 s, tres veces. Necesita Docker y las imágenes de los emuladores, y un equipo
sin otra carga: el número es de ese equipo.
"""
import json
import re
import statistics
import time

from fastapi.testclient import TestClient

from firmlab_runner import main

client = TestClient(main.app)
SKETCH = """#include <Arduino.h>
void setup() { Serial.begin(115200); }
void loop() {
  static unsigned long next = 0;
  static volatile unsigned long work = 0;
  if (WAIT) delay(20); else { for (int i = 0; i < 2000; i++) work += i; }
  if (millis() >= next) { next = millis() + 20; char s[24]; snprintf(s, sizeof s, "t=%lu\\n", (unsigned long)millis()); Serial.print(s); }
}
"""


def measure(board: str, lab: str, fmt: str, wait: bool) -> None:
    source = client.get(f"/api/build/labs/{board}/{lab}").json()["files"]
    files = {n: SKETCH.replace("WAIT", str(int(wait))) if n == "main.cpp" else t for n, t in source.items()}
    build = client.post("/api/build", json={"board": board, "lab": lab, "files": files}).json()
    assert build["ok"], build["log"][-1500:]
    while main._sessions > 0:
        time.sleep(0.2)
    with client.websocket_connect("/api/emulate") as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": fmt, "url": build["firmware"], "features": ["caps"]}))
        text = ""

        def stamps(seconds: float) -> list[tuple[float, int]]:
            nonlocal text
            out: list[tuple[float, int]] = []
            while not out or time.monotonic() - out[0][0] < seconds:
                message = ws.receive_json()
                assert message["type"] != "status" or message.get("state") != "error", message
                if message["type"] != "serial":
                    continue
                now = time.monotonic()
                *lines, text = (text + message["data"]).split("\n")
                out += [(now, int(m.group(1))) for line in lines if (m := re.fullmatch(r"t=(\d+)\r?", line))]
            return out

        stamps(3)
        for rate in (1, 2, 4):
            ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": rate}))
            stamps(1.5)
            got = []
            for _ in range(3):
                seen = stamps(5)
                got.append((seen[-1][1] - seen[0][1]) / 1000 / (seen[-1][0] - seen[0][0]))
            print(f"{board:20} {'espera ' if wait else 'ocupado'} pedido {rate}x  medido {statistics.median(got):.2f}x  ({', '.join(f'{g:.2f}' for g in got)})", flush=True)


for wait in (True, False):
    measure("esp32-s3-devkitc1", "ESPA-04", "bin", wait)
    measure("nucleo-g474re", "STA-03", "elf", wait)
