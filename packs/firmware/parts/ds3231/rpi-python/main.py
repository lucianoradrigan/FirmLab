# DS3231 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Si se detuvo, lo pone con la hora de la Pi.
from datetime import datetime
from time import sleep

from smbus2 import SMBus

DS3231, SECONDS, STATUS, TEMPERATURE = 0x68, 0x00, 0x0F, 0x11


def a_bcd(v):
    return v // 10 << 4 | v % 10


def de_bcd(v):
    return (v >> 4) * 10 + (v & 0x0F)


with SMBus(1) as bus:
    if bus.read_byte_data(DS3231, STATUS) & 0x80:
        print("ds3231: estuvo detenido, lo pongo en hora")
        h = datetime.now()
        valores = [h.second, h.minute, h.hour, h.isoweekday(), h.day, h.month, h.year % 100]
        bus.write_i2c_block_data(DS3231, SECONDS, [a_bcd(v) for v in valores])
        bus.write_byte_data(DS3231, STATUS, 0x08)
    while True:
        s, m, h, _, dia, mes, ano = bus.read_i2c_block_data(DS3231, SECONDS, 7)
        alto, bajo = bus.read_i2c_block_data(DS3231, TEMPERATURE, 2)
        grados = (alto - 256 if alto & 0x80 else alto) + (bajo >> 6) * 0.25
        print(f"20{de_bcd(ano):02}-{de_bcd(mes & 0x1F):02}-{de_bcd(dia):02} "
              f"{de_bcd(h & 0x3F):02}:{de_bcd(m):02}:{de_bcd(s):02} {grados:.2f} C")
        sleep(1)
