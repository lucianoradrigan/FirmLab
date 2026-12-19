"""Lee la consola de la placa durante N segundos y la guarda tal cual (sesión con la placa, H.2/H.3).

Uso (banco-py:1, con --device del puerto confirmado):
    python -I herramientas/leer_consola.py --puerto /dev/ttyACM0 --segundos 20 --salida <archivo> [--reiniciar]

--reiniciar pulsa EN por las líneas DTR/RTS del USB-Serial/JTAG antes de leer, para tomar el
programa desde el arranque (como esptool: no escribe nada en la flash). Las líneas se guardan con
la hora del computador al recibirlas, en una columna aparte (útil para ver huecos del USB).
"""

import argparse
import sys
import time

import serial


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--puerto", required=True)
    ap.add_argument("--segundos", type=float, required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--reiniciar", action="store_true")
    args = ap.parse_args()
    with serial.Serial(args.puerto, 115200, timeout=0.2) as p, open(args.salida, "w", encoding="utf-8") as out:
        if args.reiniciar:
            # Igual que el reset «hard» de esptool por USB-Serial/JTAG: RTS = EN en bajo un momento.
            p.dtr = False
            p.rts = True
            time.sleep(0.1)
            p.rts = False
        t0 = time.monotonic()
        resto = b""
        n = 0
        while time.monotonic() - t0 < args.segundos:
            datos = p.read(4096)
            if not datos:
                continue
            resto += datos
            *lineas, resto = resto.split(b"\n")
            for l in lineas:
                out.write(f"{time.monotonic() - t0:.3f}\t{l.decode('utf-8', 'replace').rstrip()}\n")
                n += 1
        if resto:
            out.write(f"{time.monotonic() - t0:.3f}\t{resto.decode('utf-8', 'replace').rstrip()}\n")
    print(f"{n} líneas en {args.salida}")


if __name__ == "__main__":
    sys.exit(main())
