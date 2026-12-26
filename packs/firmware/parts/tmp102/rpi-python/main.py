# TMP102 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), direccion 0x48.
from time import sleep

from smbus2 import SMBus

with SMBus(1) as bus:
    while True:
        high, low = bus.read_i2c_block_data(0x48, 0x00, 2)
        raw = (high << 8 | low) >> 4
        if raw > 0x7FF:  # negativo, en complemento a dos
            raw -= 1 << 12
        print(f"temperatura: {raw * 0.0625:.2f}")
        sleep(0.5)
