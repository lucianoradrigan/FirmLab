# Interruptor Hall A3144 en la Raspberry Pi 5: OUT GPIO17, con el pull-up de la placa. Se alimenta con 5 V.
from signal import pause

from gpiozero import Button

iman = Button(17)  # en bajo: hay iman
pasadas = 0


def paso():
    global pasadas
    pasadas += 1
    print(f"pasadas del iman: {pasadas}")


iman.when_pressed = paso
print("hall: listo")
pause()
