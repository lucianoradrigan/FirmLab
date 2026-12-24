# UNO-07: the Raspberry Pi 5's half: it sends "ping n", waits for "pong n" and never waits forever.
import time

import serial

BAUD = 115200
TIMEOUT = 1.0  # seconds without an answer before going on

port = serial.Serial("/dev/serial0", BAUD, timeout=TIMEOUT)
time.sleep(0.5)
port.reset_input_buffer()

n = good = 0
while True:
    n += 1
    port.write(f"ping {n}\n".encode())
    answer = port.readline().decode("ascii", "replace").strip()
    if answer == f"pong {n}":
        good += 1
        print(f"{n}: ida y vuelta bien ({good} de {n})")
    elif answer:
        print(f"{n}: llego otra cosa: {answer!r}")
    else:
        print(f"{n}: sin respuesta en {TIMEOUT} s")
    time.sleep(0.2)
