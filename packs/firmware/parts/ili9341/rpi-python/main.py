# Pantalla ILI9341 en la Raspberry Pi 5: MOSI GPIO10, SCK GPIO11, CS GPIO8, DC GPIO25, RST GPIO24 (SPI0, CE0). LED (la luz) a 3,3 V.
from time import sleep

import spidev
from gpiozero import DigitalOutputDevice

spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 10_000_000
dato, reinicio = DigitalOutputDevice(25), DigitalOutputDevice(24, initial_value=True)


def comando(codigo, *datos):
    dato.off()
    spi.writebytes([codigo])
    dato.on()
    if datos:
        spi.writebytes(list(datos))


def rectangulo(x, y, ancho, alto, color):
    comando(0x2A, *x.to_bytes(2), *(x + ancho - 1).to_bytes(2))
    comando(0x2B, *y.to_bytes(2), *(y + alto - 1).to_bytes(2))
    comando(0x2C)
    spi.writebytes2(color.to_bytes(2) * (ancho * alto))


reinicio.off()
sleep(0.01)
reinicio.on()
sleep(0.12)
comando(0x11)  # despierta
sleep(0.12)
comando(0x3A, 0x55)  # 16 bits por punto
comando(0x36, 0x48)  # derecha, y sus colores en orden BGR
rectangulo(0, 0, 240, 320, 0x0010)
comando(0x29)
print("pantalla: lista")
while True:
    for n in range(0, 101, 5):
        rectangulo(20, 240, 200, 30, 0x4208)
        rectangulo(20, 240, 2 * n + 1, 30, 0x07FF)
        print(n)
        sleep(0.4)
