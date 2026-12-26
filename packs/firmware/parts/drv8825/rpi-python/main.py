# NEMA 17 con un DRV8825 en la Raspberry Pi 5: STEP GPIO17, DIR GPIO27, ENABLE GPIO22, SLEEP GPIO23 (SLEEP unido a RESET).
# M0, M1 y M2 en alto: 1/32. VMOT con su fuente y 100 uF al lado; GND comun.
from time import sleep

from gpiozero import DigitalOutputDevice

paso, sentido = DigitalOutputDevice(17), DigitalOutputDevice(27)
suelta = DigitalOutputDevice(22)  # en alto suelta el motor
despierto = DigitalOutputDevice(23)

while True:
    for derecha in (1, 0):
        despierto.on()
        sleep(0.002)
        sentido.value = derecha
        for _ in range(200 * 32):  # una vuelta, despacio: Python no sostiene pasos rapidos
            paso.on()
            sleep(0.0001)
            paso.off()
            sleep(0.0003)
        despierto.off()
        print("una vuelta a la", "derecha" if derecha else "izquierda")
        sleep(0.5)
