# Amplificador MAX98357A en la Raspberry Pi 5: BCLK GPIO18, LRC GPIO19, DIN GPIO21.
# Antes: agrega «dtoverlay=hifiberry-dac» a /boot/firmware/config.txt y reinicia.
import math
import struct
import subprocess

FRECUENCIA = 48_000
NOTAS = (523.25, 659.25, 783.99, 0)  # do, mi, sol y silencio


def nota(hz, segundos=0.5):
    n = int(FRECUENCIA * segundos)
    muestras = []
    for i in range(n):
        volumen = 3277 * min(1, i / 1200, (n - i) / 1200)  # al 10 %, sin chasquidos en las puntas
        muestras += [int(volumen * math.sin(2 * math.pi * hz * i / FRECUENCIA))] * 2
    return struct.pack(f"<{len(muestras)}h", *muestras)


tocar = ["aplay", "-q", "-D", "plughw:CARD=sndrpihifiberry", "-f", "S16_LE", "-r", str(FRECUENCIA), "-c", "2", "-t", "raw"]
melodia = b"".join(nota(hz) for hz in NOTAS)
with subprocess.Popen(tocar, stdin=subprocess.PIPE) as p:
    print("parlante: listo")
    while True:
        p.stdin.write(melodia)
        print("do, mi, sol")
