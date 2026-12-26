# Sensor de gas MQ-2 en la Raspberry Pi 5, que no tiene entradas analogicas: va al AO CH0 de un MCP3008 a 3,3 V,
# por un divisor de 10 kohm (arriba) y 20 kohm (abajo). No es una alarma certificada.
from time import sleep

from gpiozero import MCP3008

VCC, RL = 5.0, 5000  # la resistencia de carga de tu modulo
canal = MCP3008(channel=0)


def ohms():
    volts = max(0.01, sum(canal.value for _ in range(32)) / 32 * 3.3 * 1.5)
    return RL * (VCC - volts) / volts


print("mq2: calentando")
sleep(180)  # unos minutos; para las cifras de su hoja, 48 horas
limpio = ohms()
print("mq2: aire limpio medido")
while True:
    razon = ohms() / limpio
    print(f"Rs/Raire: {razon:.2f}{' GAS O HUMO' if razon < 0.4 else ''}")
    sleep(0.5)
