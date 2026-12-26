# Motor con encoder y un TB6612FNG en la Raspberry Pi 5: A GPIO5, B GPIO6, AIN1 GPIO23, AIN2 GPIO24, PWMA GPIO12, STBY GPIO25.
# El motor va a VM con su fuente; GND comun. Python pierde flancos si el eje gira rapido:
# mide a poca velocidad, o cuenta con un microcontrolador.
from time import sleep

from gpiozero import DigitalOutputDevice, Motor, RotaryEncoder

COUNTS = 374  # pulsos por vuelta del eje
motor = Motor(forward=23, backward=24, enable=12)
awake = DigitalOutputDevice(25, initial_value=True)
encoder = RotaryEncoder(5, 6, max_steps=0)
before = 0
while True:
    for speed in (0.3, 0.15, 0, -0.3):
        motor.value = speed
        for _ in range(6):
            sleep(0.25)
            now = encoder.steps
            print(f"rpm: {(now - before) * 240 / COUNTS:.0f} vueltas: {now / COUNTS:.2f}")
            before = now
