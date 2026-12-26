# Solenoide de 5 V con su MOSFET en la Raspberry Pi 5: IN GPIO17. Va en VM con su propia fuente de 5 V; GND comun.
from time import monotonic, sleep

from gpiozero import DigitalOutputDevice

MAXIMO, DESCANSO = 1.0, 3  # 1 s encendido como maximo, y el triple de descanso
solenoide = DigitalOutputDevice(17)
listo = 0.0


def golpe(segundos):
    global listo
    if monotonic() < listo:
        return False
    segundos = min(segundos, MAXIMO)
    solenoide.on()
    try:
        sleep(segundos)
    finally:
        solenoide.off()
    listo = monotonic() + DESCANSO * segundos
    return True


print("solenoide: listo")
while True:
    print("golpe" if golpe(0.2) else "descansa")
    sleep(0.4)
