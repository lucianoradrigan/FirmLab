# MAX6675 con un termopar K en la Raspberry Pi 5: SO GPIO9, SCK GPIO11, CS GPIO8 (SPI0, CE0). Activa el SPI con raspi-config.
from time import sleep

import spidev

spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 1_000_000

while True:
    sleep(0.5)  # una conversion tarda hasta 0,22 s
    alto, bajo = spi.xfer2([0, 0])
    bits = alto << 8 | bajo
    if bits & 0x8002:
        print("error: el MAX6675 no contesta")
    elif bits & 0x04:
        print("error: termopar abierto")
    else:
        print(f"temperatura: {(bits >> 3) * 0.25:.2f} C")
