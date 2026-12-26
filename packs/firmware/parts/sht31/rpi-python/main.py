# SHT31 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Activa el I2C con raspi-config.
from time import sleep

from smbus2 import SMBus, i2c_msg

SHT31 = 0x44


def crc8(datos):
    crc = 0xFF
    for byte in datos:
        crc ^= byte
        for _ in range(8):
            crc = (crc << 1 ^ 0x31 if crc & 0x80 else crc << 1) & 0xFF
    return crc


with SMBus(1) as bus:
    while True:
        bus.i2c_rdwr(i2c_msg.write(SHT31, [0x24, 0x00]))
        sleep(0.016)
        leer = i2c_msg.read(SHT31, 6)
        bus.i2c_rdwr(leer)
        d = list(leer)
        if crc8(d[0:2]) == d[2] and crc8(d[3:5]) == d[5]:
            t = -45 + 175 * (d[0] << 8 | d[1]) / 65535
            print(f"temperatura: {t:.1f} humedad: {100 * (d[3] << 8 | d[4]) / 65535:.1f}")
        else:
            print("error: la suma no calza")
        sleep(1)
