# BQ25887 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Mira cada celda, no solo la suma, y activa el balance.
# Con una celda sobre 4,25 V corta la carga (REG06, bit 3) y no la reanuda sola: «python main.py sigue», tras revisar.
import sys
from time import sleep

from smbus2 import SMBus

CHIP = 0x6B
STAGE = ("sin cargar", "goteo", "precarga", "corriente", "tension", "final", "completa", "?")


def read16(bus, reg):
    high, low = bus.read_i2c_block_data(CHIP, reg, 2)
    return high << 8 | low


with SMBus(1) as bus:
    bus.write_byte_data(CHIP, 0x05, 0x8D)  # sin perro guardián; termina sola; temporizador
    bus.write_byte_data(CHIP, 0x00, (4200 - 3400) // 5)  # 4,20 V por celda
    bus.write_byte_data(CHIP, 0x01, 0x40 | 1000 // 50)  # 1,0 A
    bus.write_byte_data(CHIP, 0x15, 0x80)  # mide sin parar
    bus.write_byte_data(CHIP, 0x2A, 0xC0)  # balance automático
    if "sigue" in sys.argv:
        bus.write_byte_data(CHIP, 0x06, bus.read_byte_data(CHIP, 0x06) | 0x08)
    while True:
        top, bottom = read16(bus, 0x1F), read16(bus, 0x26)  # en mV
        print(f"{STAGE[bus.read_byte_data(CHIP, 0x0B) & 7]}: {top} + {bottom} mV, diferencia {abs(top - bottom)}")
        if bus.read_byte_data(CHIP, 0x2A) & 0x20:
            print("  baja la de arriba" if top > bottom else "  baja la de abajo")
        if max(top, bottom) > 4250:
            bus.write_byte_data(CHIP, 0x06, bus.read_byte_data(CHIP, 0x06) & ~0x08)
            print("  PELIGRO: una celda sobre 4,25 V")
        if not bus.read_byte_data(CHIP, 0x06) & 0x08:
            print("  carga detenida: revisa y corre «python main.py sigue»")
        sleep(1)
