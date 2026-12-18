# Zumbador activo en GPIO17: Buzzer de gpiozero lo enciende y lo apaga. Si pide más de unos
# pocos miliamperios, manéjalo con un transistor: un pin de la Pi da poca corriente.
from time import sleep

from gpiozero import Buzzer

zumbador = Buzzer(17)
print("zumbador activo: tres pitidos")
while True:
    for _ in range(3):
        zumbador.on()
        sleep(0.15)
        zumbador.off()
        sleep(0.15)
    print("pip pip pip")
    sleep(1.5)
