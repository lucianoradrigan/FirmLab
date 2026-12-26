# Transceptor RS-485 MAX485 en la Raspberry Pi 5: RO GPIO15, DI GPIO14, DE GPIO18 (con RE unido). Modbus RTU a 9600 baudios.
# RO entrega 5 V: pasa por un divisor. Activa el puerto serie con raspi-config, sin consola.
from time import sleep

import serial
from gpiozero import DigitalOutputDevice

habla = DigitalOutputDevice(18)
linea = serial.Serial("/dev/serial0", 9600, timeout=0.1)


def crc16(datos):
    crc = 0xFFFF
    for b in datos:
        crc ^= b
        for _ in range(8):
            crc = crc >> 1 ^ 0xA001 if crc & 1 else crc >> 1
    return crc.to_bytes(2, "little")


def registro(equipo, numero):
    pedido = bytes([equipo, 3, numero >> 8, numero & 0xFF, 0, 1])
    linea.reset_input_buffer()
    habla.on()
    linea.write(pedido + crc16(pedido))
    linea.flush()  # hasta que salga el ultimo bit
    habla.off()
    r = linea.read(7)
    if len(r) < 7 or r[0] != equipo or r[1] != 3 or crc16(r[:5]) != r[5:]:
        return None
    return int.from_bytes(r[3:5], signed=True)


print("rs485: listo")
while True:
    decimas = registro(1, 0)
    print("error: el equipo 1 no contesta" if decimas is None else f"temperatura: {decimas / 10:.1f}")
    sleep(1)
