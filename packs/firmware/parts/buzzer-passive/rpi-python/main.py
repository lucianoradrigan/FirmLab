# Zumbador pasivo en GPIO17: TonalBuzzer de gpiozero cambia la frecuencia del PWM.
from time import sleep

from gpiozero import TonalBuzzer
from gpiozero.tones import Tone

zumbador = TonalBuzzer(17, octaves=2)
print("zumbador pasivo: una escala")
while True:
    for hz in (262, 294, 330, 349, 392, 440, 494, 523):
        zumbador.play(Tone(frequency=hz))
        print(f"nota: {hz} Hz")
        sleep(0.4)
    zumbador.stop()
    sleep(0.8)
