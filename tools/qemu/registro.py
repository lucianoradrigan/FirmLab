"""Etapa 27: un lab de sensores (SEN-01…05) con su firmware entero en QEMU, y su consola y registro
I²C a archivos, en el formato del banco (el mismo que firmlab_registro.mjs para WebAssembly), para
la comparativa de tres vías: placa IM-V2, WebAssembly y QEMU.

Corre dentro del contenedor del runner (make qemu-registros): compila el lab como lo compila la
página (familia sensor-labs, formato "bin") y lo corre con el mismo puente y la misma imagen que
una sesión de la página, sin red y con el servidor de dispositivos de sim-core.

Etapa 27B: también STA-04 en la NUCLEO-G474RE, con Renode (FirmLabI2C.cs) y el mismo servidor:
el mismo driver del BME688 que SEN-02, sobre la Wire de STM32duino.

Uso: python3 tools/qemu/registro.py <SEN-0x|STA-04> <salida> [--sin-esperas] [--segundos N] [--modo real|ideal]
Escribe <salida>/consola.txt, <salida>/registro.jsonl ({at_us, address, op, reg, ack, bytes} por
transacción, en tiempo virtual) y <salida>/firmware.bin (o .elf en Renode).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "apps" / "runner"))

from firmlab_runner import builds, emulate, labs, settings  # noqa: E402

BOARD = "esp32-s3-devkitc1"
# Lab -> (placa, motor, formato). Los SEN corren como en la página con QEMU.
RENODE_LABS = {"STA-04": ("nucleo-g474re", "renode-stm32g474", "elf")}
NO_WAIT = {"SEN-02": "bme688", "SEN-03": "bmi270", "STA-04": "bme688"}


def target(lab_id: str) -> tuple[str, str, str]:
    return RENODE_LABS.get(lab_id, (BOARD, "qemu-esp32s3", "bin"))


def compile_lab(lab_id: str, no_wait: bool) -> Path:
    board, _engine, fmt = target(lab_id)
    lab = labs.find(board, lab_id, fmt)
    files = dict(lab.files)
    if no_wait:
        block = NO_WAIT[lab_id]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / f"{block}.c"
            subprocess.run(["sh", str(settings.REPO / "tools" / "wasm" / "no-wait.sh"), block, str(out)], check=True)
            files[f"{block}.c"] = out.read_text(encoding="utf-8")
    result = asyncio.run(builds.build(board, lab_id, files, fmt))
    if not result["ok"]:
        sys.exit(f"{lab_id}: no compiló\n{result['log'][-3000:]}")
    return builds.firmware_path(result["id"])


def run(lab_id: str, firmware: Path, seconds: float, mode: str) -> tuple[str, list[dict]]:
    board, engine, _fmt = target(lab_id)
    name = f"banco-qemu-registro-{os.getpid()}"
    cmd = emulate.emulator_command(engine, firmware, name, board)
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    assert proc.stdin and proc.stdout
    proc.stdin.write((json.dumps({"type": "timing", "mode": mode}) + "\n").encode())
    proc.stdin.flush()
    serial, log = "", []
    deadline = time.monotonic() + seconds
    os.set_blocking(proc.stdout.fileno(), False)
    pending = b""
    try:
        while time.monotonic() < deadline and proc.poll() is None:
            chunk = proc.stdout.read(65536)
            if not chunk:
                time.sleep(0.05)
                continue
            pending += chunk
            *lines, pending = pending.split(b"\n")
            for line in lines:
                try:
                    message = json.loads(line)
                except ValueError:
                    continue
                if message.get("type") == "serial":
                    serial += message["data"]
                elif message.get("type") == "i2c-log":
                    log.extend(message["entries"])
    finally:
        subprocess.run([settings.DOCKER, "kill", name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        proc.kill()
    return serial, log


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("lab", choices=sorted([*labs.WASM_LABS, *RENODE_LABS]))
    ap.add_argument("salida")
    ap.add_argument("--sin-esperas", action="store_true")
    ap.add_argument("--segundos", type=float, default=12)
    ap.add_argument("--modo", choices=["real", "ideal"], default="real")
    args = ap.parse_args()
    if args.sin_esperas and args.lab not in NO_WAIT:
        sys.exit(f"{args.lab} no tiene versión sin esperas")
    firmware = compile_lab(args.lab, args.sin_esperas)
    serial, log = run(args.lab, firmware, args.segundos, args.modo)
    out = Path(args.salida)
    out.mkdir(parents=True, exist_ok=True)
    shutil.copy2(firmware, out / f"firmware.{target(args.lab)[2]}")
    (out / "consola.txt").write_text(serial, encoding="utf-8")
    with open(out / "registro.jsonl", "w", encoding="utf-8") as fh:
        for e in log:
            entry = {"at_us": round(e["at"] * 1000, 3), "address": e["address"], "op": e["op"], "reg": e["reg"], "ack": e["ack"], "bytes": e["bytes"]}
            fh.write(json.dumps(entry) + "\n")
    print(f"{args.lab}{' sin esperas' if args.sin_esperas else ''}: {len(log)} transacciones, {len(serial.splitlines())} líneas de consola")


if __name__ == "__main__":
    main()
