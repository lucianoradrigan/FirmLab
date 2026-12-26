# Encoder rotativo en la Raspberry Pi 5: CLK GPIO17, DT GPIO27, SW GPIO22. Alimentado con 3V3.
from signal import pause

from gpiozero import Button, RotaryEncoder

perilla = RotaryEncoder(17, 27, max_steps=0)
pulsador = Button(22, bounce_time=0.02)
perilla.when_rotated = lambda: print(f"posicion: {perilla.steps}")
pulsador.when_pressed = lambda: print("pulsador: apretado")
pulsador.when_released = lambda: print("pulsador: suelto")
print("encoder: listo")
pause()
