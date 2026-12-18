# LDR en la Raspberry Pi: la Pi no tiene entradas analógicas, así que el divisor va a un MCP3008
# por SPI (canal 0, CE0). La LDR del 3V3 al canal 0 y 10 kΩ a GND; el MCP3008 da 0..1.
from time import sleep

from gpiozero import MCP3008

ldr = MCP3008(channel=0)
print("luz con una LDR")
while True:
    valor = ldr.value
    print(f"luz: {valor * 3.3:.2f} V {'oscuro' if valor < 0.3 else 'claro'}")
    sleep(0.3)
