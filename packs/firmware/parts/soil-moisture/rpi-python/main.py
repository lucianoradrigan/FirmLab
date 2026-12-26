# Sensor capacitivo de humedad de suelo en la Raspberry Pi 5, que no tiene entradas analogicas:
# va al OUT CH0 de un MCP3008 a 3,3 V.
from time import sleep

from gpiozero import MCP3008

SECO, AGUA = 2.54, 1.27  # volts en el aire y en un vaso de agua: mide los tuyos
canal = MCP3008(channel=0)
print("suelo: listo")
while True:
    volts = canal.value * 3.3
    humedad = max(0, min(100, round(100 * (SECO - volts) / (SECO - AGUA))))
    print(f"{volts:.2f} V humedad: {humedad} %{': riega' if humedad < 30 else ''}")
    sleep(0.5)
