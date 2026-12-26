# DHT22 en la Raspberry Pi 5: DATA GPIO4. Python no mide pulsos de 27 us: lo hace el nucleo de Linux.
# En /boot/firmware/config.txt: dtoverlay=dht11,gpiopin=4   (sirve tambien para el DHT22)
from pathlib import Path
from time import sleep

folders = [p.parent for p in Path("/sys/bus/iio/devices").glob("*/in_humidityrelative_input")]
if not folders:
    raise SystemExit("falta el dtoverlay=dht11,gpiopin=4 y reiniciar")
while True:
    sleep(2.1)
    try:
        celsius = int((folders[0] / "in_temp_input").read_text()) / 1000
        humidity = int((folders[0] / "in_humidityrelative_input").read_text()) / 1000
        print(f"temperatura: {celsius:.1f} humedad: {humidity:.1f}")
    except OSError as problem:  # una lectura que se corto: se intenta otra vez
        print(f"error: {problem}")
