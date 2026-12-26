# MOSFET de nivel logico en la Raspberry Pi 5: GATE GPIO18, con 220 ohm en serie y 10 kohm a GND.
# La carga va entre SU fuente y el drenador; si es una bobina, con su diodo. GND comun.
from time import sleep

from gpiozero import PWMOutputDevice

gate = PWMOutputDevice(18, frequency=500, initial_value=0)
while True:
    for duty in (0, 0.25, 0.5, 1):
        gate.value = duty
        print(f"ciclo: {duty * 100:.0f} %")
        sleep(1)
