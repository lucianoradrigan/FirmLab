# AS5600 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Activa el I2C con raspi-config.
from time import sleep

from smbus2 import SMBus

AS5600, STATUS, RAW_ANGLE = 0x36, 0x0B, 0x0C

with SMBus(1) as bus:
    while True:
        status = bus.read_byte_data(AS5600, STATUS)
        high, low = bus.read_i2c_block_data(AS5600, RAW_ANGLE, 2)
        if status & 0x20:
            print(f"angulo: {((high << 8 | low) & 0x0FFF) * 360 / 4096:.1f}")
        else:
            print("sin iman: el angulo no vale")
        sleep(0.1)
