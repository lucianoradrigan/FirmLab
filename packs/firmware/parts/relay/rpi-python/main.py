# Relé (módulo con transistor y diodo) en GPIO27. Un módulo de 5 V puede no conmutar con los
# 3,3 V de la Pi: revisa su umbral. Nunca red eléctrica en los labs.
from time import sleep

from gpiozero import OutputDevice

rele = OutputDevice(27, active_high=True, initial_value=False)   # active_high=False si se activa en bajo
print("rele: se cierra 1 s, se abre 1 s")
while True:
    rele.on()
    print("rele: cerrado")
    sleep(1)
    rele.off()
    print("rele: abierto")
    sleep(1)
