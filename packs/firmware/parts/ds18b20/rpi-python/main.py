# DS18B20 en la Raspberry Pi 5: DQ GPIO4, con 4,7 kohm entre DQ y 3V3.
# El núcleo de Linux habla 1-Wire: activa «1-Wire» en raspi-config y reinicia.
from pathlib import Path
from time import sleep

while True:
    sensores = sorted(Path("/sys/bus/w1/devices").glob("28-*"))
    if not sensores:
        print("error: nadie contesta (revisa la resistencia de 4,7 kohm)")
    for s in sensores:
        lineas = (s / "w1_slave").read_text().splitlines()
        if len(lineas) == 2 and lineas[0].endswith("YES"):
            print(f"{s.name} temperatura: {int(lineas[1].split('t=')[1]) / 1000:.2f}")
        else:
            print("error: la suma no calza")
    sleep(1)
