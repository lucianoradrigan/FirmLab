# APDS-9960 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Gestos, y cada segundo la proximidad y la luz.
from time import monotonic, sleep

from smbus2 import SMBus

APDS = 0x39


def leer_gesto(bus):
    suma, momento, i = [0] * 4, [0.0] * 4, 0  # arriba, abajo, izquierda, derecha
    while i < 64 and (quedan := bus.read_byte_data(APDS, 0xAE)):
        for _ in range(quedan):
            for k, v in enumerate(bus.read_i2c_block_data(APDS, 0xFC, 4)):
                suma[k] += v
                momento[k] += v * i
            i += 1
    arriba, abajo, izquierda, derecha = (m / max(s, 1) for m, s in zip(momento, suma))
    vertical, horizontal = abajo - arriba, derecha - izquierda
    if max(abs(vertical), abs(horizontal)) < 1:
        return "no se entiende"
    if abs(vertical) > abs(horizontal):
        return "arriba" if vertical > 0 else "abajo"
    return "izquierda" if horizontal > 0 else "derecha"


with SMBus(1) as bus:
    print(f"apds9960: listo, chip 0x{bus.read_byte_data(APDS, 0x92):X}")
    # Luz de 100 ms x4, proximidad y gestos con 8 destellos de 16 us; despues, encenderlo.
    for registro, valor in ((0x81, 219), (0x8E, 0x87), (0x8F, 0x09), (0xA0, 40), (0xA1, 30), (0xA6, 0x87), (0x80, 0x47)):
        bus.write_byte_data(APDS, registro, valor)
    ultimo = 0.0
    while True:
        if bus.read_byte_data(APDS, 0xAF) & 1:
            print(f"gesto: {leer_gesto(bus)}")
        if monotonic() - ultimo >= 1:
            ultimo = monotonic()
            print(f"proximidad: {bus.read_byte_data(APDS, 0x9C)} luz: {bus.read_word_data(APDS, 0x94)}")
        sleep(0.02)
