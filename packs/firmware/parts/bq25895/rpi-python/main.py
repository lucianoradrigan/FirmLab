# BQ25895 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Carga con el límite de la celda, no con el del cargador.
# La carga queda en 768 mA siempre: es menos de lo que la NCR18650B acepta con frío (0,81 A) y con calor (1,625 A).
# ANTES DEL PROGRAMA EL CHIP CARGA SOLO, A 2,048 A, y este ejemplo no maneja su pin /CE. Por eso la celda se conecta
# después de leer «cargador: listo», y otra vez en ese orden si el chip se queda sin entrada y sin celda.
# Solo con USB de 5 V: para 9 V se usa el circuito de carga rápida, que sí maneja /CE.
from time import sleep

from smbus2 import SMBus

CHIP, CHARGE, OFF, ON = 0x6A, 0x03, 0x0A, 0x1A
STAGE = ("sin cargar", "precarga", "carga rapida", "completa")
# Registro y valor. Sin el perro guardián del chip, estos límites siguen ahí aunque el programa se cuelgue.
LIMITS = (
    (0x07, 0x8D),  # sin perro guardián; termina sola, con su temporizador de 12 h
    (0x04, 768 // 64),  # corriente: 768 mA
    (0x06, (4192 - 3840) // 16 << 2 | 2),  # 4,192 V: nunca sobre 4,20
    (0x00, 0x40 | (500 - 100) // 50),  # 500 mA de entrada
    (0x02, 0x70),  # mide cada segundo, y no le pide más tensión al cargador USB
)


def limits_kept(bus):
    return all(bus.read_byte_data(CHIP, reg) == value for reg, value in LIMITS)


def start_charge(bus):
    """Apaga la carga, escribe los límites, los vuelve a leer y solo entonces la permite."""
    bus.write_byte_data(CHIP, CHARGE, OFF)
    for reg, value in LIMITS:
        bus.write_byte_data(CHIP, reg, value)
    if bus.read_byte_data(CHIP, CHARGE) != OFF or not limits_kept(bus):
        return False
    bus.write_byte_data(CHIP, CHARGE, ON)
    return bus.read_byte_data(CHIP, CHARGE) == ON


print("todavia sin celda: espera el aviso para conectarla")
print("solo USB de 5 V; para 9 V, el circuito de carga rapida")
with SMBus(1) as bus:
    ready = False
    while True:
        try:
            if ready and not limits_kept(bus):  # se reinició y olvidó sus límites
                ready = False
            if not ready:
                ready = start_charge(bus)
                print("cargador: listo" if ready else "error: el BQ25895 no guardo sus limites: desconecta la celda")
                sleep(1.1)  # su primera medición tarda 1 s
                continue
            status, fault = bus.read_byte_data(CHIP, 0x0B), bus.read_byte_data(CHIP, 0x0C) & 0x3F
            volts = 2.304 + (bus.read_byte_data(CHIP, 0x0E) & 0x7F) * 0.020
            amps = (bus.read_byte_data(CHIP, 0x12) & 0x7F) * 50
            cool = 21 + (bus.read_byte_data(CHIP, 0x10) & 0x7F) * 0.465 > 68  # bajo unos 10 C: la corriente no cambia
            print(f"{STAGE[status >> 3 & 3]}: celda {volts:.2f} V, {amps} mA", "fria" if cool else "", f"falla 0x{fault:X}" if fault else "")
        except OSError:
            ready = False
            print("error: el BQ25895 no contesta: desconecta la celda")
        sleep(1)
