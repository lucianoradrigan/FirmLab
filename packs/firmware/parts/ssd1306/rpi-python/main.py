# Pantalla OLED SSD1306 de 128x64 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), direccion 0x3C.
from math import sin

from smbus2 import SMBus

OLED = 0x3C
INIT = [0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0x8D, 0x14, 0x20, 0x00, 0xA1, 0xC8,
        0xDA, 0x12, 0x81, 0x7F, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF]

with SMBus(1) as bus:
    for c in INIT:  # 8D 14 prende la bomba de carga; AF, la pantalla
        bus.write_byte_data(OLED, 0x00, c)
    frame = 0
    while True:
        screen = bytearray(1024)  # 8 franjas de 128 columnas; el bit 0 es el de arriba
        for x in range(128):
            y = 32 + round(24 * sin((x + frame) * 0.1))
            screen[(y // 8) * 128 + x] |= 1 << (y % 8)
        for c in (0x21, 0, 127, 0x22, 0, 7):
            bus.write_byte_data(OLED, 0x00, c)
        for i in range(0, 1024, 32):
            bus.write_i2c_block_data(OLED, 0x40, list(screen[i : i + 32]))
        frame += 4
