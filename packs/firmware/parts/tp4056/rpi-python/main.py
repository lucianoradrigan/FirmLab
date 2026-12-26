# TP4056 en la Raspberry Pi 5: CHRG GPIO17, STDBY GPIO27. Dos luces, dos pines.
from time import sleep

from gpiozero import InputDevice

first, second = InputDevice(17, pull_up=True), InputDevice(27, pull_up=True)
before = ""
while True:
    a, b = first.is_active, second.is_active  # activo: en bajo
    now = "sin celda" if a and b else "cargando" if a else "completa" if b else "sin entrada, o temperatura fuera de rango"
    if now != before:  # solo cuando cambia
        print(now)
    before = now
    sleep(0.05)
