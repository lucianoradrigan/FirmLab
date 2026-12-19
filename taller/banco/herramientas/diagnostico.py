"""Habla con el firmware de diagnóstico (firmware/diagnostico) de cualquier placa con perfil.

Uso (dentro de banco-py, con el puerto confirmado pasado con --device):

    python -I herramientas/diagnostico.py --placa <id> --puerto <puerto> [comando ...] [--salida crudo/<id>/diagnostico/x.log]

El firmware se compila y flashea antes para esa placa (herramientas/compilar.py --firmware diagnostico).

Sin comandos, espera el informe que el firmware imprime al arrancar (o pide "diag").
Cada comando es una línea del firmware: "diag", "sd", "blink 4 5", "watch 0 15", "fxl".
Imprime solo las líneas que empiezan con "DIAG ". No guarda MAC ni identificadores únicos:
el firmware no los imprime y aquí además se filtra cualquier cosa con forma de MAC.
"""

import argparse
import re
import sys
import time

import os

import serial

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perfil  # noqa: E402

MAC = re.compile(r"([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}")


def leer_hasta(puerto, fin, limite_s):
    """Lee líneas DIAG hasta ver una que empiece con `fin` o hasta el límite de tiempo."""
    lineas = []
    t_fin = time.monotonic() + limite_s
    while time.monotonic() < t_fin:
        crudo = puerto.readline()
        if not crudo:
            continue
        linea = MAC.sub("<mac>", crudo.decode("utf-8", "replace").strip())
        if not linea.startswith("DIAG "):
            continue
        cuerpo = linea[5:]
        if cuerpo == "listo":
            if fin == "listo":
                return lineas, True
            continue
        lineas.append(cuerpo)
        print(cuerpo, flush=True)
        if cuerpo.startswith(fin):
            return lineas, True
    return lineas, False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--placa", required=True, help="id de un perfil en placas/")
    ap.add_argument("--puerto", required=True)
    ap.add_argument("--salida")
    ap.add_argument("--limite", type=float, default=20.0, help="segundos por comando")
    ap.add_argument("--pausa", type=float, default=0.0, help="segundos de espera entre comandos")
    ap.add_argument("--espera-inicial", type=float, default=0.0, help="segundos antes del primer comando")
    ap.add_argument("comandos", nargs="*")
    args = ap.parse_args()

    try:
        prf = perfil.cargar(args.placa)
    except perfil.PerfilInvalido as e:
        sys.exit(str(e))
    todas = []
    with serial.Serial(args.puerto, perfil.baudios(prf), timeout=0.5) as p:
        # Abrir el puerto puede reiniciar la placa, que entonces imprime su informe de arranque.
        # Se espera a que la línea quede callada 2,5 s (máximo 20 s) antes de mandar comandos.
        callada_desde = time.monotonic()
        t_max = time.monotonic() + 20
        while time.monotonic() < t_max and time.monotonic() - callada_desde < 2.5:
            if p.readline():
                callada_desde = time.monotonic()
        p.reset_input_buffer()
        comandos = args.comandos or ["diag"]
        time.sleep(args.espera_inicial)
        for i, cmd in enumerate(comandos):
            if i:
                time.sleep(args.pausa)
            print(f"== {time.strftime('%H:%M:%S')} {cmd}", flush=True)
            p.write((cmd + "\n").encode())
            p.flush()
            limite = args.limite
            m = re.match(r"(blink|watch) \d+ (\d+)$|fijo \d+ \d+ (\d+)$", cmd)
            if m:
                limite += int(m.group(2) or m.group(3)) + 5  # blink: n s (500 ms + 500 ms); watch: s segundos
            lineas, ok = leer_hasta(p, "listo", limite)
            todas += [f"> {cmd}"] + lineas
            if not ok:
                print(f"AVISO: '{cmd}' no terminó en {limite:.0f} s", file=sys.stderr)

    if args.salida:
        os.makedirs(os.path.dirname(args.salida) or ".", exist_ok=True)
    with open(args.salida, "w", encoding="utf-8") as f:
            f.write("\n".join(todas) + "\n")


if __name__ == "__main__":
    main()
