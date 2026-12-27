# BQ25895 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Carga con el límite de la celda, no con el del cargador.
# El chip carga solo, a 2,048 A, antes del programa y si se cuelga: con 500 mA de entrada no pasa el límite de la celda.
from time import sleep

from smbus2 import SMBus

CHIP, CELL_MA, COOL_MA = 0x6A, 1536, 704  # NCR18650B: 1,625 A, y la mitad bajo 10 C
STAGE = ("sin cargar", "precarga", "carga rapida", "completa")

with SMBus(1) as bus:
    bus.write_byte_data(CHIP, 0x04, COOL_MA // 64)  # corriente: empieza suave
    bus.write_byte_data(CHIP, 0x07, 0x9D)  # perro guardián de 40 s, termina sola
    bus.write_byte_data(CHIP, 0x06, (4192 - 3840) // 16 << 2 | 2)  # 4,192 V
    bus.write_byte_data(CHIP, 0x00, 0x40 | (500 - 100) // 50)  # 500 mA de entrada: el perro guardián no lo borra
    bus.write_byte_data(CHIP, 0x02, 0x70)  # mide cada segundo
    while True:
        bus.write_byte_data(CHIP, 0x03, 0x5A)  # aquí estoy: el perro guardián parte de cero
        status, fault = bus.read_byte_data(CHIP, 0x0B), bus.read_byte_data(CHIP, 0x0C) & 0x3F
        cool = 21 + (bus.read_byte_data(CHIP, 0x10) & 0x7F) * 0.465 > 68  # bajo unos 10 C
        bus.write_byte_data(CHIP, 0x04, (COOL_MA if cool else CELL_MA) // 64)
        volts = 2.304 + (bus.read_byte_data(CHIP, 0x0E) & 0x7F) * 0.020
        amps = (bus.read_byte_data(CHIP, 0x12) & 0x7F) * 50
        print(f"{STAGE[status >> 3 & 3]}: celda {volts:.2f} V, {amps} mA", "fria" if cool else "", f"falla 0x{fault:X}" if fault else "")
        sleep(1)
