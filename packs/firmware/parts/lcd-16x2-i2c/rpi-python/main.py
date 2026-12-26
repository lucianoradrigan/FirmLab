# Pantalla LCD de 16x2 con PCF8574 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), direccion 0x27.
# La pantalla va a 5 V: SDA y SCL pasan por un adaptador de niveles a 3,3 V.
from time import monotonic, sleep

from smbus2 import SMBus

LCD, RS, E, LIGHT = 0x27, 1, 4, 8

with SMBus(1) as bus:

    def nibble(high, rs):
        out = (high & 0xF0) | rs | LIGHT
        bus.write_byte(LCD, out | E)  # la pantalla lee cuando E baja
        bus.write_byte(LCD, out)

    def send(value, rs=0):
        nibble(value, rs)
        nibble(value << 4, rs)
        sleep(0.002 if value < 4 and not rs else 0.0001)

    def text(line, words):
        send(0x80 | (0x40 if line else 0))
        for c in words.ljust(16)[:16]:
            send(ord(c), RS)

    sleep(0.05)
    for _ in range(3):
        nibble(0x30, 0)
        sleep(0.005)
    nibble(0x20, 0)
    for c in (0x28, 0x0C, 0x06, 0x01):
        send(c)
    text(0, "FirmLab")
    start = monotonic()
    while True:
        text(1, f"van {monotonic() - start:6.0f} s")
        sleep(0.25)
