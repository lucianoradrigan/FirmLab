# HC-SR04 en la Raspberry Pi: TRIG en GPIO5 y ECHO en GPIO6 con un divisor (1 kΩ arriba, 2 kΩ
# abajo): la Pi no tolera los 5 V del ECHO. DistanceSensor de gpiozero dispara y mide el eco.
# La Pi del navegador no simula este sensor (sus pines no se mueven solos): corre en la Pi real.
from time import sleep

from gpiozero import DistanceSensor

sensor = DistanceSensor(echo=6, trigger=5, max_distance=4)
print("distancia por ultrasonido")
while True:
    print(f"distancia: {sensor.distance * 100:.0f} cm")
    sleep(0.2)
