# PCA9685 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Servos con su propia fuente en V+; GND comun.
from time import sleep

from smbus2 import SMBus

PCA, MODE1, LED0, PRE_SCALE = 0x40, 0x00, 0x06, 0xFE

with SMBus(1) as bus:
    scale = round(25_000_000 / (4096 * 50)) - 1
    bus.write_byte_data(PCA, MODE1, 0x10)  # dormido: solo asi acepta la frecuencia
    bus.write_byte_data(PCA, PRE_SCALE, scale)
    bus.write_byte_data(PCA, MODE1, 0x20)  # despierto, con autoincremento
    sleep(0.001)
    hz = 25_000_000 / (4096 * (scale + 1))
    while True:
        for us in (1000, 1500, 2000, 1500):
            counts = round(us * hz * 4096 / 1e6)
            bus.write_i2c_block_data(PCA, LED0, [0, 0, counts & 0xFF, counts >> 8])
            print(f"canal 0: {us} us")
            sleep(0.7)
