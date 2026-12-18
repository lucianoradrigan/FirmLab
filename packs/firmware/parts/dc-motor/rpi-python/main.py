# Motor DC con un TB6612FNG en la Raspberry Pi: AIN1 GPIO23, AIN2 GPIO24, PWMA GPIO12, STBY
# GPIO25. Las salidas son de 3,3 V y el TB6612FNG las acepta. El motor va en VM con su fuente.
from time import sleep

from gpiozero import DigitalOutputDevice, PWMOutputDevice

ain1 = DigitalOutputDevice(23)
ain2 = DigitalOutputDevice(24)
pwma = PWMOutputDevice(12, frequency=1000)
stby = DigitalOutputDevice(25, initial_value=True)


def motor(speed):
    """speed entre -1 y 1: el signo es el sentido, el valor la velocidad."""
    ain1.value = speed > 0
    ain2.value = speed < 0
    pwma.value = abs(speed)


print("motor: acelera, frena y cambia de sentido")
while True:
    for s in (0.25, 0.5, 1.0, 0.0, -0.5, -1.0, 0.0):
        motor(s)
        print(f"velocidad: {s}")
        sleep(0.7)
