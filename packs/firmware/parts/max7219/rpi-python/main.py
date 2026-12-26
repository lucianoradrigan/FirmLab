# Matriz de 8 x 8 con MAX7219 en la Raspberry Pi 5: DIN GPIO10, CLK GPIO11, CS GPIO8 (SPI0, CE0). VCC a 5 V, con un adaptador de nivel en las tres senales.
from time import sleep

import spidev

spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 1_000_000
GRANDE = [0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18, 0x00]
CHICO = [0x00, 0x24, 0x7E, 0x7E, 0x3C, 0x18, 0x00, 0x00]


def dibuja(filas):
    for i, fila in enumerate(filas):
        spi.xfer2([i + 1, fila])


for registro, valor in ((0x0F, 0), (0x09, 0), (0x0B, 7), (0x0A, 1)):
    spi.xfer2([registro, valor])
dibuja(CHICO)
spi.xfer2([0x0C, 1])  # despierta, ya con su dibujo
print("matriz: lista")
while True:
    dibuja(GRANDE)
    print("late")
    sleep(0.3)
    dibuja(CHICO)
    sleep(0.7)
