# ADS1115 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). A0 y A1 por turnos, en el rango de 4,096 V.
from time import sleep

from smbus2 import SMBus

ADS1115, CONVERSION, CONFIG = 0x48, 0, 1


def medir(bus, entrada):
    config = 0x8000 | (4 + entrada) << 12 | 1 << 9 | 1 << 8 | 4 << 5 | 3
    bus.write_i2c_block_data(ADS1115, CONFIG, [config >> 8, config & 0xFF])
    while not bus.read_i2c_block_data(ADS1115, CONFIG, 2)[0] & 0x80:
        sleep(0.001)
    datos = bus.read_i2c_block_data(ADS1115, CONVERSION, 2)
    return int.from_bytes(bytes(datos), "big", signed=True) * 4.096 / 32768


with SMBus(1) as bus:
    while True:
        for entrada in range(2):
            print(f"A{entrada}: {medir(bus, entrada):.4f} V")
        sleep(0.5)
