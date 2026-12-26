# Servo de bus (AX-12A) en la Raspberry Pi 5: TX GPIO14, RX GPIO15, DIR GPIO18.
# TX y RX se juntan con un buffer 74LS241; su salida de 5 V pasa por un divisor hacia RX.
from time import sleep

import serial
from gpiozero import DigitalOutputDevice

talk = DigitalOutputDevice(18)  # en alto: habla la Pi
port = serial.Serial("/dev/serial0", 57600, timeout=0.05)


def send(ident, code, params):
    body = [ident, len(params) + 2, code, *params]
    talk.on()
    port.reset_input_buffer()
    port.write(bytes([0xFF, 0xFF, *body, ~sum(body) & 0xFF]))
    port.flush()
    talk.off()


while True:
    for goal in (300, 700, 512):
        send(1, 3, [30, goal & 0xFF, goal >> 8])
        port.read(6)
        sleep(1.2)
        send(1, 2, [36, 2])
        b = port.read(8)
        if len(b) == 8 and ~sum(b[2:7]) & 0xFF == b[7]:
            print(f"pedido: {goal * 300 / 1023:.1f} esta en: {(b[5] | b[6] << 8) * 300 / 1023:.1f}")
        else:
            print("error: el servo 1 no contesta")
