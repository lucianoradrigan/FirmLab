# Final de carrera en la Raspberry Pi 5: NC GPIO17 y COM a GND. En alto: llego al tope, o el cable esta cortado.
from signal import pause

from gpiozero import DigitalInputDevice

tope = DigitalInputDevice(17, pull_up=True)  # activo: en bajo, camino libre
tope.when_deactivated = lambda: print("ALTO: tope o cable cortado")
tope.when_activated = lambda: print("libre")
print("final de carrera: listo")
pause()
