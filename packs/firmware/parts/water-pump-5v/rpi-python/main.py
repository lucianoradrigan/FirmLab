# Bomba de agua de 5 V con su MOSFET en la Raspberry Pi 5: IN GPIO17. Va en VM con su propia fuente; GND comun.
from time import sleep

from gpiozero import DigitalOutputDevice

ML_POR_SEGUNDO, MAXIMO = 25, 8  # mide la tuya con un vaso; y nunca mas de 8 s
bomba = DigitalOutputDevice(17)


def regar(ml):
    segundos = min(ml / ML_POR_SEGUNDO, MAXIMO)
    bomba.on()
    try:
        sleep(segundos)
    finally:
        bomba.off()
    print(f"regado: {ML_POR_SEGUNDO * segundos:.0f} ml")


print("bomba: lista")
while True:
    regar(50)
    sleep(3)  # de verdad: horas, y segun la humedad del suelo
