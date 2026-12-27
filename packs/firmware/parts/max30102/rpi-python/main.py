# MAX30102 en la Raspberry Pi 5: SDA GPIO2, SCL GPIO3 (bus I2C 1). Pulso de un dedo quieto.
# NO es un equipo medico: no sirve para diagnosticar ni para vigilar a nadie.
from time import monotonic, sleep

from smbus2 import SMBus

CHIP, POR_SEGUNDO, DEDO = 0x57, 50, 50000

with SMBus(1) as bus:
    bus.write_byte_data(CHIP, 0x09, 0x40)  # reinicio
    sleep(0.01)
    if bus.read_byte_data(CHIP, 0xFF) != 0x15:
        raise SystemExit("error: el MAX30102 no contesta")
    # Promedia 4; 4096 nA, 200 por segundo y 18 bits; 7,2 mA en cada LED; punteros a cero; rojo e infrarrojo.
    for registro, valor in ((0x08, 0x50), (0x0A, 0x2B), (0x0C, 0x24), (0x0D, 0x24), (0x04, 0), (0x05, 0), (0x06, 0), (0x09, 0x03)):
        bus.write_byte_data(CHIP, registro, valor)
    print("max30102: listo. No es un equipo medico")
    nivel = onda = 0.0
    abajo, desde, latidos, visto, ir = False, 0, [], monotonic(), 0
    while True:
        escribe, _, lee = bus.read_i2c_block_data(CHIP, 0x04, 3)
        for _ in range((escribe - lee) % 32):
            b = bus.read_i2c_block_data(CHIP, 0x07, 6)
            ir = (b[3] & 3) << 16 | b[4] << 8 | b[5]
            if ir < DEDO:
                nivel, latidos = 0.0, []
                continue
            if nivel == 0:
                nivel, onda, desde = float(ir), 0.0, 0
            nivel += (ir - nivel) / 64
            onda += (ir - nivel - onda) / 3
            desde += 1
            if not abajo and onda < -nivel * 0.002 and desde > POR_SEGUNDO * 0.3:
                abajo = True
                latidos = (latidos + [desde])[-5:]
                desde = 0
            elif abajo and onda > 0:
                abajo = False
            if desde > POR_SEGUNDO * 2:
                latidos = []
        if monotonic() - visto >= 1:
            visto = monotonic()
            if ir < DEDO:
                print("pon el dedo, quieto")
            elif len(latidos) < 5:
                print("midiendo...")
            else:
                print(f"pulso: {round(POR_SEGUNDO * 60 * 4 / sum(latidos[1:]))} por minuto")
        sleep(0.04)
