"""Pasa capturas hechas antes del 2026-12-14 a los nombres de columna del contrato y de sim-core.

BME688: temp_adc→adc_temp, press_adc→adc_press, hum_adc→adc_hum, gas_adc→adc_gas,
press_pa→press_hpa (÷100); unidades %HR→%RH y Ω→ohm. BMI270: °/s→dps en meta.
Uso: python -I herramientas/reprocesar_columnas.py <carpeta de sesión> ...
"""
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capturar import COLUMNAS  # noqa: E402

RENOMBRE = {"temp_adc": "adc_temp", "press_adc": "adc_press", "hum_adc": "adc_hum", "gas_adc": "adc_gas"}

for carpeta in sys.argv[1:]:
    meta_p, data_p = os.path.join(carpeta, "meta.json"), os.path.join(carpeta, "data.csv")
    meta = json.load(open(meta_p, encoding="utf-8"))
    s = meta["sensor"]
    with open(data_p, encoding="utf-8", newline="") as fh:
        filas = list(csv.reader(fh))
    cab = [RENOMBRE.get(c, c) for c in filas[0]]
    if "press_pa" in cab:
        i = cab.index("press_pa")
        cab[i] = "press_hpa"
        for f in filas[1:]:
            f[i] = f"{int(f[i]) / 100:.2f}"
    if cab != list(COLUMNAS[s]):
        sys.exit(f"{carpeta}: columnas inesperadas {cab}")
    with open(data_p, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(cab)
        w.writerows(filas[1:])
    meta["columnas"] = COLUMNAS[s]
    with open(meta_p, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=2)
    print("ok", carpeta)
