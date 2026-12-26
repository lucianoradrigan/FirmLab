# Receptor GPS NEO-6M en la Raspberry Pi 5: TX GPIO15. Su antena, mirando al cielo.
# Activa el puerto serie con raspi-config, sin consola.
from functools import reduce

import serial


def grados(texto, lado, cifras):
    valor = int(texto[:cifras]) + float(texto[cifras:]) / 60  # grados y minutos pegados
    return -valor if lado in "SW" else valor


print("gps: listo")
with serial.Serial("/dev/serial0", 9600, timeout=2) as gps:
    while True:
        linea = gps.readline().decode("ascii", "replace").strip()
        cuerpo, _, suma = linea.lstrip("$").partition("*")
        if not linea.startswith("$") or f"{reduce(lambda a, c: a ^ ord(c), cuerpo, 0):02X}" != suma:
            continue
        c = cuerpo.split(",")
        if c[0].endswith("GGA"):
            if c[6] == "0":
                print(f"satelites: {int(c[7] or 0)}  sin posicion: a cielo abierto")
            else:
                print(f"satelites: {int(c[7])}  lat {grados(c[2], c[3], 2):.5f}  lon {grados(c[4], c[5], 3):.5f}")
