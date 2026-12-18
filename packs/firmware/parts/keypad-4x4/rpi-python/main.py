# Teclado 4×4 en la Raspberry Pi: filas en GPIO16, 20, 21 y 26 (salidas), columnas en GPIO19,
# 13, 22 y 4 (entradas con pull-up). Barrido: una fila en bajo a la vez.
# La Pi del navegador no simula el teclado (las columnas no siguen a las filas): corre en la Pi real.
from time import sleep

from gpiozero import DigitalInputDevice, DigitalOutputDevice

filas = [DigitalOutputDevice(p, initial_value=True) for p in (16, 20, 21, 26)]
columnas = [DigitalInputDevice(p, pull_up=True) for p in (19, 13, 22, 4)]
TECLAS = ["123A", "456B", "789C", "*0#D"]


def leer():
    for f, fila in enumerate(filas):
        fila.off()
        for c, col in enumerate(columnas):
            if col.value == 0:
                fila.on()
                return TECLAS[f][c]
        fila.on()
    return None


print("teclado: aprieta una tecla")
ultima = None
while True:
    tecla = leer()
    if tecla != ultima:
        sleep(0.02)
        if leer() == tecla:
            if tecla:
                print(f"tecla: {tecla}")
            ultima = tecla
    sleep(0.005)
