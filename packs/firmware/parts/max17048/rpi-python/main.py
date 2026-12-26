# MAX17048 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Tensión, carga y ritmo de una celda, y un aviso al 10 %.
from time import sleep

from smbus2 import SMBus

CHIP, CONFIG_10 = 0x36, [0x97, 32 - 10]  # compensación de fábrica y alerta al 10 %


def read16(bus, reg):
    high, low = bus.read_i2c_block_data(CHIP, reg, 2)
    return high << 8 | low


with SMBus(1) as bus:
    bus.write_i2c_block_data(CHIP, 0x0C, CONFIG_10)
    while True:
        rate = read16(bus, 0x16)
        rate -= 1 << 16 if rate > 0x7FFF else 0  # con signo: negativo al gastarse
        print(f"celda: {read16(bus, 0x02) * 78.125e-6:.3f} V carga: {read16(bus, 0x04) / 256:.1f} % ritmo: {rate * 0.208:.1f} %/h")
        if read16(bus, 0x0C) & 0x20:  # la alerta queda puesta hasta que se borra
            print("POCA CARGA")
            bus.write_i2c_block_data(CHIP, 0x0C, CONFIG_10)
        sleep(1)
