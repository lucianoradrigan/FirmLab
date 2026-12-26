# ACS712 de 5 A en la Raspberry Pi 5, que no tiene entradas analogicas: va al OUT CH0 de un MCP3008 a 3,3 V,
# por un divisor de 10 kohm (arriba) y 20 kohm (abajo). Al partir, la carga apagada.
from time import sleep

from gpiozero import MCP3008

VOLTS_POR_AMPERE = 0.185  # la version de 5 A
canal = MCP3008(channel=0)


def leer():
    return sum(canal.value for _ in range(100)) / 100 * 3.3 * 1.5


cero = leer()
print(f"acs712: cero en {cero:.3f} V")
while True:
    print(f"corriente: {(leer() - cero) / VOLTS_POR_AMPERE:.2f} A")
    sleep(0.5)
