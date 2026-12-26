# ESC y motor brushless en la Raspberry Pi 5: SIGNAL GPIO18. SIN HELICE sobre la mesa.
from time import sleep

from gpiozero import Servo

# Servo va de -1 a 1: el minimo del ESC es -1 (1000 us) y el maximo, 1 (2000 us).
esc = Servo(18, initial_value=-1, min_pulse_width=0.001, max_pulse_width=0.002)
print("esc: al minimo, para que se arme")
sleep(3)
while True:
    for us in (1100, 1200, 1300, 1000):
        esc.value = (us - 1500) / 500
        print(f"pulso: {us}")
        sleep(1.5)
