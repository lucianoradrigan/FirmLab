# BQ24074 en la Raspberry Pi 5: CHG GPIO17, PGOOD GPIO27. PGOOD dice si hay entrada; CHG, si carga.
from time import sleep

from gpiozero import InputDevice

first, second = InputDevice(17, pull_up=True), InputDevice(27, pull_up=True)
before = ""
while True:
    a, b = first.is_active, second.is_active  # activo: en bajo
    now = "sin entrada: el equipo vive de la celda" if not b else "cargando" if a else "completa"
    if now != before:  # solo cuando cambia
        print(now)
    before = now
    sleep(0.05)
