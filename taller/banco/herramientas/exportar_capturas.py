"""Pasa capturas de crudo/ a entregas/sensores/<sensor>/capturas/<escenario>/<sesion>/ (contrato §5).

Uso: python -I herramientas/exportar_capturas.py <carpeta crudo de sesión> <escenario> [--segundos N]
Recorta a t_s ≤ N si se pide (y lo anota en meta.json), y renombra el escenario si hace falta
(las capturas conjuntas se guardan como «quieto»; para el BME688 el contrato dice «reposo»).
"""
import argparse
import json
import os
import sys

ap = argparse.ArgumentParser()
ap.add_argument("origen")
ap.add_argument("escenario")
ap.add_argument("--segundos", type=float)
ap.add_argument("--base", default="entregas/sensores")
a = ap.parse_args()

meta = json.load(open(os.path.join(a.origen, "meta.json"), encoding="utf-8"))
sesion = os.path.basename(a.origen.rstrip("/"))
destino = os.path.join(a.base, meta["sensor"], "capturas", a.escenario, sesion)
previa = os.path.join(destino, "meta.json")
if os.path.isfile(previa):
    otra = json.load(open(previa, encoding="utf-8"))
    if (otra.get("placa"), otra.get("chip")) != (meta["placa"], meta["chip"]):
        sys.exit(f"{destino} ya tiene una sesión de {otra.get('placa')}/{otra.get('chip')}: "
                 "numera las sesiones de este chip a continuación (s03, s04…)")
os.makedirs(destino, exist_ok=True)
n = 0
with open(os.path.join(a.origen, "data.csv"), encoding="utf-8") as fi, \
        open(os.path.join(destino, "data.csv"), "w", encoding="utf-8") as fo:
    fo.write(fi.readline())
    ultimo = 0.0
    for linea in fi:
        t = float(linea.split(",", 1)[0])
        if a.segundos is not None and t > a.segundos:
            break
        fo.write(linea)
        n += 1
        ultimo = t
if meta["escenario"] != a.escenario:
    meta["escenario_original"] = meta["escenario"]
    meta["escenario"] = a.escenario
if a.segundos is not None and n < meta["muestras"]:
    meta["recorte"] = (f"Se entregan los primeros {a.segundos:.0f} s de {meta['duracion_s']:.0f} s "
                       "(límite de tamaño de la entrega). La captura completa está en el banco.")
    meta["duracion_s"] = round(ultimo, 3)
    meta["muestras"] = n
    meta["huecos"] = [h for h in meta["huecos"] if h["desde_t_s"] <= a.segundos]
with open(os.path.join(destino, "meta.json"), "w", encoding="utf-8") as fh:
    json.dump(meta, fh, ensure_ascii=False, indent=2)
    fh.write("\n")
print(destino, n, os.path.getsize(os.path.join(destino, "data.csv")))
