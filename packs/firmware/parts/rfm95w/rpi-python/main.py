# Radio LoRa RFM95W en la Raspberry Pi 5: MOSI GPIO10, MISO GPIO9, SCK GPIO11, CS GPIO8, RST GPIO25 (SPI0, CE0). Solo 3,3 V, y siempre con su antena.
# Solo escucha. Antes de enviar algo, revisa la banda y la potencia permitidas en tu pais.
from time import sleep

import spidev
from gpiozero import DigitalOutputDevice

MHZ, FACTOR = 915, 7  # America: 915. Europa: 868. El factor, igual en las dos radios
spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 1_000_000
reinicio = DigitalOutputDevice(25, initial_value=True)


def lee(reg, n=1):
    return bytes(spi.xfer2([reg] + [0] * n)[1:])


def pon(reg, valor):
    spi.xfer2([reg | 0x80, valor])


reinicio.off()
sleep(0.001)
reinicio.on()
sleep(0.01)
while lee(0x42)[0] in (0x00, 0xFF):  # el numero de su version
    print("error: la RFM95W no contesta")
    sleep(1)
pasos = MHZ * 16384  # pasos de 61 Hz
for reg, valor in ((0x01, 0x00), (0x01, 0x80), (0x06, pasos >> 16), (0x07, pasos >> 8 & 0xFF), (0x08, pasos & 0xFF),
                   (0x1D, 0x72), (0x1E, FACTOR << 4 | 0x04), (0x26, 0x0C if FACTOR > 10 else 0x04), (0x0D, 0), (0x01, 0x85)):
    pon(reg, valor)
print("lora: escucha")
while True:
    avisos = lee(0x12)[0]
    if avisos & 0x40:
        pon(0x12, 0xFF)
        pon(0x0D, lee(0x10)[0])  # donde empieza el paquete
        datos = lee(0x00, lee(0x13)[0])
        ruido = int.from_bytes(lee(0x19), signed=True) / 4
        print("error: llego danado" if avisos & 0x20 else f"llega: {datos.decode(errors='replace')}  senal {lee(0x1A)[0] - 137} dBm, sobre el ruido {ruido} dB")
    sleep(0.01)
