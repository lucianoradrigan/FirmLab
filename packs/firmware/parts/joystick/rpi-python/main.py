# Joystick de dos ejes en la Raspberry Pi 5, que no tiene entradas analogicas: VRX CH0, VRY CH1, SW GPIO17.
# VRX y VRY van a los canales 0 y 1 de un MCP3008 a 3,3 V.
from time import sleep

from gpiozero import MCP3008, Button

ZONA_MUERTA = 0.08
x, y, pulsador = MCP3008(channel=0), MCP3008(channel=1), Button(17)
centro_x, centro_y = x.value, y.value  # al partir, sin tocarlo


def porciento(valor, centro):
    parte = (valor - centro) / centro
    return 0 if abs(parte) < ZONA_MUERTA else max(-100, min(100, round(parte * 100)))


print("joystick: listo")
while True:
    print(f"x: {porciento(x.value, centro_x)} y: {porciento(y.value, centro_y)}{' apretado' if pulsador.is_pressed else ''}")
    sleep(0.2)
