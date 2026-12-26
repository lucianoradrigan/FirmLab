# BMA530 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), direccion 0x18.
import struct
from time import sleep

from smbus2 import SMBus

BMA = 0x18

with SMBus(1) as bus:
    print(f"id: 0x{bus.read_byte_data(BMA, 0x00):02X} (debe ser 0xC2)")
    bus.write_byte_data(BMA, 0x30, 0x00)  # se apaga para cambiar el rango
    bus.write_byte_data(BMA, 0x32, 0x0D)  # +-4 g
    bus.write_byte_data(BMA, 0x30, 0x0F)
    sleep(0.02)
    while True:
        x, y, z = struct.unpack("<hhh", bytes(bus.read_i2c_block_data(BMA, 0x18, 6)))
        print("g: " + ", ".join(f"{v * 4 / 32768:.2f}" for v in (x, y, z)))
        sleep(0.2)
