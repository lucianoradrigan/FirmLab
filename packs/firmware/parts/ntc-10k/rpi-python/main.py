# Termistor NTC de 10 kohm en la Raspberry Pi 5, que no tiene entradas analogicas: va al OUT CH0 de un MCP3008.
# 10 kohm a 3V3 y el NTC a GND.
from math import log
from time import sleep

from gpiozero import MCP3008

R_FIJA, R25, BETA = 10_000, 10_000, 3977  # B25/85 de su hoja de datos
canal = MCP3008(channel=0)

while True:
    parte = canal.value  # parte de la alimentacion que cae en el NTC
    if parte < 0.01:
        print("error: NTC en corto")
    elif parte > 0.99:
        print("error: NTC suelto")
    else:
        ohms = R_FIJA * parte / (1 - parte)
        kelvin = 1 / (1 / 298.15 + log(ohms / R25) / BETA)
        print(f"resistencia: {ohms:.0f} ohm temperatura: {kelvin - 273.15:.1f}")
    sleep(0.5)
