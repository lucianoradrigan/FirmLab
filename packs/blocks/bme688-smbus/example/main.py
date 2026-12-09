"""Ejemplo del bloque bme688-smbus: una lectura por segundo del BME688 en el bus I²C 1 de la Pi.

En la Pi: pip install smbus2==0.5.1, activa I²C en raspi-config y conecta SDA (pin 3), SCL
(pin 5), 3V3 y GND. En FirmLab corre en el navegador contra el modelo del sensor: mueve los
deslizadores y mira cómo cambian los números.
"""
import time

from smbus2 import SMBus

from bme688_smbus import ADDR_HIGH, BME688

with SMBus(1) as bus:
    sensor = BME688(bus, ADDR_HIGH)
    for _ in range(5):
        r = sensor.read()
        gas = "sin gas" if r["gas_ohm"] is None else f"{r['gas_ohm']} ohm"
        print(f"{r['temperature_c']:.2f} C  {r['pressure_hpa']:.2f} hPa  {r['humidity_pct']:.1f} %HR  {gas}")
        time.sleep(1)
