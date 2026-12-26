# VL53L0X en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), con los ajustes de encendido del chip.
from time import sleep

from smbus2 import SMBus

VL53L0X, START, CLEAR, INTERRUPT, RESULT, MODEL = 0x29, 0x00, 0x0B, 0x13, 0x14, 0xC0

with SMBus(1) as bus:
    print("vl53l0x: listo" if bus.read_byte_data(VL53L0X, MODEL) == 0xEE else "error: no es un VL53L0X")
    while True:
        bus.write_byte_data(VL53L0X, START, 1)
        for _ in range(100):
            sleep(0.002)
            if bus.read_byte_data(VL53L0X, INTERRUPT) & 7:
                break
        d = bus.read_i2c_block_data(VL53L0X, RESULT, 12)
        bus.write_byte_data(VL53L0X, CLEAR, 1)
        if d[0] >> 3 & 0x0F == 11:
            print(f"distancia: {d[10] << 8 | d[11]} mm")
        else:
            print("distancia: nada a la vista")
        sleep(0.1)
