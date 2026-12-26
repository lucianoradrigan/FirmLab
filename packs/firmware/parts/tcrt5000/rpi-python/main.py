# Sensor de linea TCRT5000 en la Raspberry Pi 5, que no tiene entradas analogicas: AO CH0, DO GPIO17.
# AO va al canal 0 de un MCP3008 a 3,3 V. Al partir, ponlo sobre el piso claro.
from time import sleep

from gpiozero import MCP3008, DigitalInputDevice

ao, do = MCP3008(channel=0), DigitalInputDevice(17, pull_up=False)
blanco = ao.value
print(f"linea: blanco en {blanco * 3.3:.2f} V")
while True:
    donde = "linea negra" if ao.value > blanco + 0.25 else "piso claro"
    print(f"{ao.value * 3.3:.2f} V: {donde} (DO en {'alto' if do.value else 'bajo'})")
    sleep(0.2)
