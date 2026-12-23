# LED RGB en la Raspberry Pi: R GPIO17, G GPIO27, B GPIO22, cada color con su resistencia.
# Con ánodo común, active_high=False: la pata común va a 3,3 V y enciende el nivel bajo.
from time import sleep

from gpiozero import RGBLED

led = RGBLED(red=17, green=27, blue=22, active_high=True)
COLORS = [(1, 0, 0), (1, 0.5, 0), (0, 1, 0), (0, 0.7, 0.7), (0, 0, 1), (0.55, 0, 0.8)]

print("rgb: rojo, amarillo, verde, celeste, azul, morado")
while True:
    for color in COLORS:
        led.color = color
        print("color:", color)
        sleep(0.8)
