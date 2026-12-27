# BQ76920 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Lee tres celdas, balancea la más alta y maneja los cortes.
from time import sleep

from smbus2 import SMBus

CHIP = 0x08
CELLS = ((0x0C, 0), (0x0E, 1), (0x14, 4))  # VC1, VC2 y VC5: así van tres celdas

with SMBus(1) as bus:
    bus.write_byte_data(CHIP, 0x01, 0)  # si venía de un corte, ninguna celda sigue descargándose
    g1, g2 = bus.read_byte_data(CHIP, 0x50), bus.read_byte_data(CHIP, 0x59)
    gain = (365 + ((g1 & 0x0C) << 1 | g2 >> 5)) / 1000  # mV por cuenta: cada chip trae la suya
    offset = bus.read_byte_data(CHIP, 0x51)
    offset -= 256 if offset > 127 else 0

    def trip(millivolts):
        """El umbral, en las cuentas del chip: se guardan sus 8 bits del medio."""
        return int((millivolts - offset) / gain) >> 4 & 0xFF

    bus.write_byte_data(CHIP, 0x0B, 0x19)  # lo pide la hoja
    bus.write_byte_data(CHIP, 0x09, trip(4250))  # corta la carga sobre 4,25 V
    bus.write_byte_data(CHIP, 0x0A, trip(2800))  # y la descarga bajo 2,80 V
    bus.write_byte_data(CHIP, 0x04, 0x10)  # empieza a medir
    sleep(0.3)
    bus.write_byte_data(CHIP, 0x00, 0xFF)  # borra las fallas viejas
    bus.write_byte_data(CHIP, 0x05, 0x03)  # permite cargar y descargar
    try:
        while True:
            mv = []
            for reg, _ in CELLS:
                high, low = bus.read_i2c_block_data(CHIP, reg, 2)
                mv.append(round(((high & 0x3F) << 8 | low) * gain + offset))
            top, apart = mv.index(max(mv)), max(mv) - min(mv)
            balance = apart > 10 and mv[top] > 3700
            bus.write_byte_data(CHIP, 0x01, 1 << CELLS[top][1] if balance else 0)
            print(" + ".join(map(str, mv)), f"mV, diferencia {apart}", f"baja la {top + 1}" if balance else "")
            fault = bus.read_byte_data(CHIP, 0x00)
            if fault & 0x0C:
                print("  CORTE de carga" if fault & 0x04 else "  CORTE de descarga")
                if (fault & 0x04 and max(mv) < 4150) or (fault & 0x08 and min(mv) > 3000):
                    bus.write_byte_data(CHIP, 0x00, fault & 0x0C)  # con margen, o cortaría otra vez
                    bus.write_byte_data(CHIP, 0x05, 0x03)
            sleep(1)
    finally:  # al salir o ante un error: el chip no deja de balancear por su cuenta
        bus.write_byte_data(CHIP, 0x01, 0)
