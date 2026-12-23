# Motor paso a paso 28BYJ-48 con su plaquita ULN2003 en la Raspberry Pi: IN1 GPIO17, IN2 GPIO18,
# IN3 GPIO27, IN4 GPIO22. El motor, con su propia fuente de 5 V; los GND, unidos.
# La caja real es 1:63,68: una vuelta son 4076 medios pasos, no 4096.
from time import sleep

from gpiozero import DigitalOutputDevice

coils = [DigitalOutputDevice(p) for p in (17, 18, 27, 22)]
SEQ = [(1, 0, 0, 0), (1, 1, 0, 0), (0, 1, 0, 0), (0, 1, 1, 0), (0, 0, 1, 0), (0, 0, 1, 1), (0, 0, 0, 1), (1, 0, 0, 1)]
phase = 0


def turn(half_steps):
    """Medios pasos: positivos en el orden IN1 a IN4, negativos al revés."""
    global phase
    way = 1 if half_steps > 0 else -1
    for _ in range(abs(half_steps)):
        phase = (phase + way) % 8
        for coil, on in zip(coils, SEQ[phase]):
            coil.value = on
        sleep(0.002)  # Linux no es de tiempo real: más lento que en un microcontrolador


print("paso a paso: media vuelta y vuelta")
while True:
    turn(2038)
    print("medio giro: adelante")
    sleep(0.5)
    turn(-2038)
    print("medio giro: atras")
    for coil in coils:
        coil.off()
    sleep(1)
