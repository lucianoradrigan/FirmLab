# MCP73831 en la Raspberry Pi 5: STAT GPIO17, por un divisor: el alto de STAT es de 5 V.
# Bajo: cargando. Alto: completa. Sin celda, el divisor lo deja en bajo.
from time import monotonic, sleep

from gpiozero import InputDevice

stat = InputDevice(17, pull_up=None, active_state=True)
before, since = None, monotonic()
while True:
    now = stat.is_active
    if now != before:  # solo cuando cambia
        print("completa" if now else "cargando, o sin celda", f"({monotonic() - since:.0f} s)")
        before, since = now, monotonic()
    sleep(0.05)
