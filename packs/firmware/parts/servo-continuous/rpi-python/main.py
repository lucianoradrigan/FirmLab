# Servo de rotación continua en la Raspberry Pi con gpiozero: el mismo pulso que un servo de posición,
# en GPIO18, pero manda la velocidad. value 0 (1500 µs) es quieto; -1 y 1, a fondo hacia cada lado.
# El servo va con su propia fuente de 5 V; GND común.
from time import sleep

from gpiozero import Servo

servo = Servo(18, initial_value=0, min_pulse_width=0.001, max_pulse_width=0.002)
print("servo continuo: quieto, a un lado, al otro")
while True:
    for value in (0, -0.4, -1, 0, 0.4, 1):
        servo.value = value
        print(f"pulso: {1500 + round(value * 500)}")
        sleep(0.9)
