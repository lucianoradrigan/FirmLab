# Display de 4 digitos TM1637 en la Raspberry Pi 5: CLK GPIO23, DIO GPIO24. VCC a 3,3 V. Muestra la hora.
from time import localtime, sleep

from gpiozero import OutputDevice

CIFRAS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F]
reloj, dato = OutputDevice(23, initial_value=True), OutputDevice(24, initial_value=True)


def manda(*valores):
    dato.off()  # DIO baja con CLK en alto: empieza
    for valor in valores:
        for i in range(8):
            reloj.off()
            dato.value = valor >> i & 1
            reloj.on()
        reloj.off()
        dato.off()  # el chip tambien lo baja: es su respuesta
        reloj.on()
        reloj.off()
    reloj.on()
    dato.on()  # DIO sube con CLK en alto: termina


punto = False
while True:
    t = localtime()
    punto = not punto
    cifras = [CIFRAS[int(c)] for c in f"{t.tm_hour:02}{t.tm_min:02}"]
    cifras[1] |= 0x80 if punto else 0
    manda(0x40)
    manda(0xC0, *cifras)
    manda(0x88 | 2)  # encendido, brillo 2 de 7
    print(f"{t.tm_hour:02}:{t.tm_min:02}")
    sleep(0.5)
