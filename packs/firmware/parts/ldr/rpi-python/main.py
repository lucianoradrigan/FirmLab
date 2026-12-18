# LDR en la Raspberry Pi: la Pi no tiene entradas analógicas, así que el divisor va a un MCP3008
# por SPI0 (CE0). La LDR del 3V3 al canal 0 y 10 kΩ a GND. Se lee con spidev: tres bytes por
# conversión (inicio, modo simple y canal, relleno); la respuesta trae los 10 bits.
from time import sleep

import spidev

VREF = 3.3
spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 1_000_000


def leer(canal):
    r = spi.xfer2([1, (8 + canal) << 4, 0])
    return ((r[1] & 3) << 8) | r[2]


print("luz con una LDR")
while True:
    cuenta = leer(0)
    volts = cuenta * VREF / 1023
    print(f"luz: {volts:.2f} V {'oscuro' if volts < 1.0 else 'claro'}")
    sleep(0.3)
