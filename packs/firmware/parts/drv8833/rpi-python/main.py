# Dos motores con un DRV8833 en la Raspberry Pi 5: AIN1 GPIO12, AIN2 GPIO13, BIN1 GPIO18, BIN2 GPIO19, SLEEP GPIO23.
# Los motores van a VM con su propia fuente; GND comun.
from time import sleep

from gpiozero import DigitalOutputDevice, Motor

despierto = DigitalOutputDevice(23, initial_value=True)
motor_a, motor_b = Motor(12, 13), Motor(18, 19)
print("motores: listos")
while True:
    for que, a, b in (("adelante", 0.8, 0.8), ("gira en el lugar", 0.6, -0.6), ("atras", -0.8, -0.8), ("quieto", 0, 0)):
        motor_a.value, motor_b.value = a, b
        print(que)
        sleep(1.2)
