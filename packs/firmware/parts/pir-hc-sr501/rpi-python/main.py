# Sensor PIR en la Raspberry Pi 5: OUT GPIO17. Se alimenta con 5 V y su salida es de 3 V.
from signal import pause

from gpiozero import DigitalInputDevice

pir = DigitalInputDevice(17, pull_up=False)
pir.when_activated = lambda: print("movimiento")
pir.when_deactivated = lambda: print("quieto")
print("pir: listo (al encenderlo, dale un minuto)")
pause()
