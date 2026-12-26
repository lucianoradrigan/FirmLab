# Dos motores con un modulo L298N en la Raspberry Pi 5: ENA GPIO12, IN1 GPIO5, IN2 GPIO6, ENB GPIO13, IN3 GPIO23, IN4 GPIO24.
# Saca los puentes de ENA y ENB. Los motores van a la bornera con su propia fuente; GND comun.
from time import sleep

from gpiozero import Motor

motor_a = Motor(forward=5, backward=6, enable=12)
motor_b = Motor(forward=23, backward=24, enable=13)
print("motores: listos")
while True:
    for que, a, b in (("adelante", 0.8, 0.8), ("gira en el lugar", 0.6, -0.6), ("atras", -0.8, -0.8), ("quieto", 0, 0)):
        motor_a.value, motor_b.value = a, b
        print(que)
        sleep(1.2)
