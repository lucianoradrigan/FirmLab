# STUSB4500 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Pide 9 V y 2 A al cargador USB-C, y muestra lo acordado.
# Los perfiles van en RAM: se pierden al sacar el cable. La memoria del chip no se toca.
from time import sleep

from smbus2 import SMBus

CHIP = 0x28


def profile(mv, ma):
    """Un perfil fijo: voltios en pasos de 50 mV, corriente en pasos de 10 mA."""
    return (mv // 50 << 10 | ma // 10).to_bytes(4, "little")


with SMBus(1) as bus:
    for i, byte in enumerate(profile(9000, 2000)):  # perfil 2
        bus.write_byte_data(CHIP, 0x89 + i, byte)
    bus.write_byte_data(CHIP, 0x70, 2)  # usa solo los perfiles 1 y 2
    bus.write_byte_data(CHIP, 0x51, 0x0D)  # el mensaje: volver a negociar...
    bus.write_byte_data(CHIP, 0x1A, 0x26)  # ...y enviarlo
    while True:
        sleep(1)
        agreed = int.from_bytes(bytes(bus.read_byte_data(CHIP, 0x91 + i) for i in range(4)), "little")
        if agreed:  # qué oferta de la lista del cargador tomó, y con cuánta corriente
            print(f"oferta {agreed >> 28 & 7} del cargador, hasta {(agreed & 0x3FF) * 10} mA")
        else:
            print("sin acuerdo: el cable da 5 V, o no hay cargador")
