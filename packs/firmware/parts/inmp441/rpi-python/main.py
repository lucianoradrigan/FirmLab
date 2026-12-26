# Microfono INMP441 en la Raspberry Pi 5: SCK GPIO18, WS GPIO19, SD GPIO20, L/R a GND.
# Antes: agrega «dtoverlay=googlevoicehat-soundcard» a /boot/firmware/config.txt y reinicia.
import math
import struct
import subprocess

FRECUENCIA, MUESTRAS = 48_000, 4_800
grabar = ["arecord", "-q", "-D", "plughw:CARD=sndrpigooglevoi", "-f", "S32_LE", "-r", str(FRECUENCIA), "-c", "2", "-t", "raw"]
with subprocess.Popen(grabar, stdout=subprocess.PIPE) as p:
    print("inmp441: listo")
    while datos := p.stdout.read(MUESTRAS * 8):
        izquierdo = struct.unpack(f"<{len(datos) // 4}i", datos)[::2]
        medio = sum(izquierdo) / len(izquierdo)
        rms = math.sqrt(sum((v - medio) ** 2 for v in izquierdo) / len(izquierdo)) / 2**31
        # Con 94 dB SPL entrega -26 dB de su maximo (hoja de datos, tabla 1).
        print(f"sonido: {20 * math.log10(max(rms, 1e-7) * math.sqrt(2)) + 26 + 94:.1f} dB")
