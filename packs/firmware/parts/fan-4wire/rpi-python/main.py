# Ventilador de 4 hilos en la Raspberry Pi 5: PWM GPIO12, TACH GPIO17. El motor va en VM con su fuente de 12 V; GND comun.
# 25 kHz solo salen por hardware: agrega «dtoverlay=pwm,pin=12,func=4» a /boot/firmware/config.txt y reinicia.
from pathlib import Path
from time import sleep

from gpiozero import DigitalInputDevice

PERIODO = 40_000  # ns: 25 kHz
chip = next(Path("/sys/class/pwm").glob("pwmchip*"))
canal = chip / "pwm0"
if not canal.exists():
    (chip / "export").write_text("0")
    sleep(0.2)
(canal / "period").write_text(str(PERIODO))
(canal / "enable").write_text("1")
pulsos = 0


def pulso():
    global pulsos
    pulsos += 1


tacometro = DigitalInputDevice(17, pull_up=True)
tacometro.when_activated = pulso
print("ventilador: listo")
while True:
    for porciento in (100, 50, 20):
        (canal / "duty_cycle").write_text(str(PERIODO * porciento // 100))
        sleep(2)  # que llegue a su velocidad
        antes = pulsos
        sleep(1)
        rpm = (pulsos - antes) * 60 // 2
        print(f"{porciento} % -> {rpm} rpm{': TRABADO' if rpm < 100 else ''}")
