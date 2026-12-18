# Servo en la Raspberry Pi con gpiozero: AngularServo en GPIO18 genera el cuadro de 20 ms y el
# pulso de 1 a 2 ms para 0..180 grados. El servo va con su propia fuente de 5 V; GND común.
# En la Pi real el PWM por software tiembla: para un servo firme usa la fábrica de pines lgpio
# o un controlador PCA9685.
from time import sleep

from gpiozero import AngularServo

servo = AngularServo(18, min_angle=0, max_angle=180, min_pulse_width=0.001, max_pulse_width=0.002)
print("servo: barrido de 0 a 180 grados")
while True:
    for deg in range(0, 181, 30):
        servo.angle = deg
        print(f"angulo: {deg}")
        sleep(0.5)
