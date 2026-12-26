# Sensor de fuerza FSR en la Raspberry Pi 5, que no tiene entradas analogicas: va al OUT CH0 de un MCP3008 a 3,3 V.
# El FSR a 3V3 y 10 kohm a GND.
from time import sleep

from gpiozero import MCP3008

canal = MCP3008(channel=0)
print("fsr: listo")
while True:
    parte = canal.value
    if parte < 0.01:
        print("nadie aprieta")
    else:
        ohms = max(1, 10_000 * (1 - parte) / parte)
        # La curva tipica de su guia: 1250 ohm con 1 kg. Es una estimacion, no una balanza.
        print(f"resistencia: {ohms:.0f} ohm fuerza: unos {1000 * (1250 / ohms) ** (1 / 0.72):.0f} g")
    sleep(0.3)
