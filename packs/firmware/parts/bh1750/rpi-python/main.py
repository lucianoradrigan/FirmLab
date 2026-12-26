# BH1750 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Activa el I2C con raspi-config.
from time import sleep

from smbus2 import SMBus, i2c_msg

BH1750, CONTINUOUS_HIGH = 0x23, 0x10

with SMBus(1) as bus:
    bus.write_byte(BH1750, CONTINUOUS_HIGH)
    sleep(0.18)
    while True:
        leer = i2c_msg.read(BH1750, 2)
        bus.i2c_rdwr(leer)
        alto, bajo = list(leer)
        print(f"luz: {(alto << 8 | bajo) / 1.2:.0f} lx")
        sleep(0.25)
