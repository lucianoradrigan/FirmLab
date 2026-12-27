# NEMA 17 con un TMC2209 en la Raspberry Pi 5: STEP GPIO17, DIR GPIO27, ENABLE GPIO22 (EN o ENN en el modulo).
# MS1 y MS2 sueltos: 1/8. VMOT (5,5 a 29 V) con su fuente y 100 uF al lado; GND comun.
from time import sleep

from gpiozero import DigitalOutputDevice

paso, sentido = DigitalOutputDevice(17), DigitalOutputDevice(27)
suelta = DigitalOutputDevice(22, initial_value=True)  # en alto suelta el motor

while True:
    for derecha in (1, 0):
        suelta.off()
        sentido.value = derecha
        sleep(0.001)
        for _ in range(200 * 8):  # una vuelta, despacio: Python no sostiene pasos rapidos
            paso.on()
            sleep(0.0001)
            paso.off()
            sleep(0.0007)
        sleep(0.05)
        suelta.on()
        print("una vuelta a la", "derecha" if derecha else "izquierda")
        sleep(0.5)
