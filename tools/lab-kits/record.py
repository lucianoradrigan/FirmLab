#!/usr/bin/env python3
"""Línea P, P6: corre un programa del ESP32-S3 en QEMU con su planta y graba lo que imprime.

Lo usan las fallas escondidas de los labs (el registro que ve el alumno es real, no escrito a mano) y las
pruebas. Corre dentro del contenedor del runner: ver tools/lab-kits/record.sh.

    record.py <guion.json> <salida.json>

guion: [{"id", "lab", "files"?: {"main.cpp": …} | "patch"?: [archivo, buscar, cambiar] | "bin"?: ruta, "device"?: {"model","pins","options"},
         "format"?: "bin", "mark"?: true, "seconds": n, "say"?: [[segundo, "input", {…}] | [segundo, "serial", "texto"] |
                                  [segundo, "i2c", {"model","address","values"}] | [segundo, "reset", null]]}]
salida: {id: {"ok", "log"?, "serial", "states": [[segundo, {…}], …]}}   (segundos del reloj de pared)
"""
import json
import secrets
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from firmlab_runner import main, settings

BOARD = "esp32-s3-devkitc1"
client = TestClient(main.app)


def run(job: dict) -> dict:
    if "bin" in job:
        # Una imagen completa compilada aparte (ESP-IDF): queda como una compilación más del runner.
        job_id = secrets.token_hex(8)
        folder = settings.JOBS / job_id
        folder.mkdir(parents=True)
        (folder / "firmware.bin").write_bytes(Path(job["bin"]).read_bytes())
        meta = {"id": job_id, "board": BOARD, "lab": job["lab"], "format": "bin", "ok": True}
        (folder / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
        firmware = f"api/build/{job_id}/firmware"
    else:
        if patch := job.get("patch"):
            # El programa del repositorio con un solo cambio: así se fabrican las fallas de los kits.
            name, find, change = patch
            job["files"] = client.get(f"/api/build/labs/{BOARD}/{job['lab']}").json()["files"]
            assert job["files"][name].count(find) == 1, f"{job['id']}: {name}"
            job["files"][name] = job["files"][name].replace(find, change)
        build = client.post("/api/build", json={"board": BOARD, "lab": job["lab"], "files": job["files"], "format": job.get("format")}).json()
        if not build.get("ok"):
            return {"ok": False, "log": str(build.get("log", build))[-3000:]}
        firmware = build["firmware"]
    while main._sessions > 0:
        time.sleep(0.2)
    serial, states = [], []
    say = sorted(job.get("say", []), key=lambda s: s[0])
    with client.websocket_connect("/api/emulate") as ws:
        send = lambda **m: ws.send_text(json.dumps({"v": 1, **m}))  # noqa: E731
        if device := job.get("device"):
            send(type="device", id="system", model=device["model"], pins=device["pins"], options=device.get("options", {}))
        send(type="load", board=BOARD, format="bin", url=firmware)
        first = ws.receive_json()
        if first["type"] != "ready":
            return {"ok": False, "log": json.dumps(first)}
        start = time.monotonic()
        while (now := time.monotonic() - start) < job["seconds"]:
            while say and say[0][0] <= now:
                _, kind, what = say.pop(0)
                if job.get("mark"):
                    # Lo que se hizo, en su lugar del registro: las pruebas de los pasos guiados lo leen así.
                    serial.append(f"\n<<<{json.dumps(what, ensure_ascii=False) if kind != 'serial' else what.strip()}>>>\n")
                if kind == "serial":
                    send(type="serial", data=what)
                elif kind == "i2c":
                    send(type="i2c", **what)
                elif kind == "reset":
                    send(type="reset")
                else:
                    send(type="device-input", id="system", values=what)
            m = ws.receive_json()
            if m["type"] == "serial":
                serial.append(m["data"])
            elif m["type"] == "device" and m["id"] == "system":
                states.append([round(now, 2), m["state"]])
            elif m["type"] == "status" and m.get("state") == "halted":
                return {"ok": False, "log": json.dumps(m), "serial": "".join(serial), "states": states}
            # Sin mensajes no se avanza: la velocidad llega cada segundo y sirve de reloj.
    return {"ok": True, "serial": "".join(serial), "states": states}


if __name__ == "__main__":
    jobs = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out = {}
    for job in jobs:
        out[job["id"]] = run(job)
        print(job["id"], "ok" if out[job["id"]]["ok"] else "FALLA", flush=True)
    Path(sys.argv[2]).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
