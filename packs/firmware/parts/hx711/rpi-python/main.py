# HX711 con una celda de carga en la Raspberry Pi 5: DOUT GPIO5, SCK GPIO6. Tara al partir y luego gramos.
# Linux puede interrumpir en mitad de un pulso: si el reloj queda en alto, la lectura se descarta.
from time import perf_counter, sleep

from gpiozero import DigitalInputDevice, DigitalOutputDevice

dout, reloj = DigitalInputDevice(5, pull_up=False), DigitalOutputDevice(6)
CUENTAS_POR_GRAMO = 859.0  # celda de 5 kg y 2 mV/V: ajustalo con un peso conocido


def leer():
    while True:
        while dout.value:
            sleep(0.001)
        bits, bien = 0, True
        for i in range(25):
            t = perf_counter()
            reloj.on()
            dato = dout.value
            reloj.off()
            bien = bien and perf_counter() - t < 60e-6
            if i < 24:
                bits = bits << 1 | dato
        if bien:
            return bits - (1 << 24) if bits & 0x800000 else bits


tara = sum(leer() for _ in range(8)) / 8
print("hx711: tara lista, pon el peso")
while True:
    print(f"peso: {(leer() - tara) / CUENTAS_POR_GRAMO:.1f} g")
    sleep(0.3)
