# NEMA 17 con un A4988 en la Raspberry Pi 5: STEP GPIO17, DIR GPIO27, ENABLE GPIO22.
# VMOT con su fuente y 100 uF al lado; GND comun. Ajusta la corriente antes de conectar el motor.
from time import sleep

from gpiozero import DigitalOutputDevice

step = DigitalOutputDevice(17)
way = DigitalOutputDevice(27)
off = DigitalOutputDevice(22)  # en alto suelta el motor
MICRO = 16

while True:
    for direction in (1, 0):
        way.value = direction
        for i in range(200 * MICRO):  # una vuelta, despacio: Python no sostiene pasos rapidos
            step.on()
            sleep(0.0002)
            step.off()
            sleep(0.0008)
        print("una vuelta", "a la derecha" if direction else "a la izquierda")
        sleep(0.5)
