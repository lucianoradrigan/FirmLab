# INA226 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1), en serie con el positivo de la carga, resistencia de 0,1 ohm.
from time import sleep

from smbus2 import SMBus

INA226, BUS, POWER, CURRENT, CALIBRATION = 0x40, 2, 3, 4, 5
CAL = 512  # cada cuenta de corriente vale 0,1 mA


def leer(bus, registro, signo=False):
    return int.from_bytes(bytes(bus.read_i2c_block_data(INA226, registro, 2)), "big", signed=signo)


with SMBus(1) as bus:
    bus.write_i2c_block_data(INA226, CALIBRATION, [CAL >> 8, CAL & 0xFF])
    while True:
        volts = leer(bus, BUS) * 0.00125
        print(f"tension: {volts:.2f} V corriente: {leer(bus, CURRENT, True) * 0.1:.1f} mA "
              f"potencia: {leer(bus, POWER) * 2.5:.0f} mW")
        sleep(0.5)
