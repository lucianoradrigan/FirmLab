# Registro 74HC595 con ocho LED en la Raspberry Pi 5: SER GPIO17, SRCLK GPIO27, RCLK GPIO22.
from time import sleep

from gpiozero import DigitalOutputDevice

dato, reloj, muestra = DigitalOutputDevice(17), DigitalOutputDevice(27), DigitalOutputDevice(22)


def enciende(valor):
    for i in range(7, -1, -1):  # el primero termina en QH
        dato.value = valor >> i & 1
        reloj.on()
        reloj.off()
    muestra.on()  # y ahora se ven los ocho
    muestra.off()


print("74hc595: listo")
while True:
    for i in range(8):
        enciende(1 << i)
        sleep(0.1)
    for n in range(16):
        enciende(n)
        sleep(0.15)
    print("otra vez")
