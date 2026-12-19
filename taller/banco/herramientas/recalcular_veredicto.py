"""Recalcula el veredicto de los modelos con el criterio v2 (D2), sin cambiar sus métricas.

Uso (banco-py o cualquier Python 3): python -I herramientas/recalcular_veredicto.py [entregas/sensores]

Por cada modelo: lee su metricas.json, calcula sd_real (la desviación estándar de la captura de
validación, en el mismo tramo con que se comparó el modelo), la agrega a cada magnitud y vuelve a
poner `veredicto` según contrato_v2.veredicto_estadistico. El resto de las métricas no se toca.
Imprime el veredicto de antes y el de ahora, para el informe.
"""
import csv
import json
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import contrato_v2  # noqa: E402

BASE = sys.argv[1] if len(sys.argv) > 1 else "entregas/sensores"
IMU = {"bmi270"}


def columna(mag, columnas):
    if mag.get("columna"):
        return mag["columna"]
    if mag["nombre"] in columnas:
        return mag["nombre"]
    return next(c for c in columnas if c.startswith(mag["nombre"] + "_") and c != mag.get("registro"))


def leer(ruta):
    with open(ruta, encoding="utf-8", newline="") as fh:
        filas = list(csv.DictReader(fh))
    return filas


def duracion_modelo(carpeta):
    """El tramo que reproduce un modelo de reproducción (sus segundos), o None."""
    d = os.path.join(carpeta, "data.csv")
    if not os.path.isfile(d):
        return None
    t = [float(f["t_s"]) for f in leer(d)]
    return t[-1] - t[0]


def main():
    cambios = []
    for sensor in sorted(os.listdir(BASE)):
        mods = os.path.join(BASE, sensor, "modelos")
        for mid in sorted(os.listdir(mods)) if os.path.isdir(mods) else []:
            carpeta = os.path.join(mods, mid)
            modelo = json.load(open(os.path.join(carpeta, "model.json"), encoding="utf-8"))
            ruta_m = os.path.join(carpeta, "metricas.json")
            met = json.load(open(ruta_m, encoding="utf-8"))
            filas = leer(os.path.join(BASE, sensor, met["validado_con"][0], "data.csv"))
            tramo = duracion_modelo(carpeta) if modelo["tipo"] == "reproduccion" else None
            if tramo is not None:
                t0 = float(filas[0]["t_s"])
                filas = [f for f in filas if float(f["t_s"]) - t0 <= tramo]
            columnas = list(filas[0])
            vs = []
            usa_d21 = False
            for mag in modelo["magnitudes"]:
                m = met["por_magnitud"].get(mag["nombre"])
                if m is None:
                    continue
                valores = [float(f[columna(mag, columnas)]) for f in filas]
                m["sd_real"] = float(f"{statistics.pstdev(valores):.6g}")
                tol = contrato_v2.tolerancia_reposo(sensor, mag["nombre"], modelo.get("origen", {}).get("escenario"))
                usa_d21 = usa_d21 or tol is not None
                vs.append(contrato_v2.veredicto_estadistico(m, sensor in IMU, tol))
            antes = met["veredicto"]
            met["veredicto"] = contrato_v2.peor(vs)
            por = ", ".join(f"{n}={v}" for n, v in zip([m["nombre"] for m in modelo["magnitudes"]], vs))
            nota = (f" Veredicto v2 (D2, Etapa 18.2): |error_medio| ≤ 0,1·sd_real, razon_sd 0,8–1,25"
                    f"{' y razon_allan_1s 0,7–1,4' if sensor in IMU else ''} = bueno; el doble de cada margen = aceptable."
                    + (" D2.1 (contrato v2.1): en reposo, la cota del error medio es max(0,1·sd_real, la tolerancia de la hoja"
                       " de datos, herramientas/tolerancias_reposo.json)." if usa_d21 else "")
                    + f" Por magnitud: {por}.")
            notas = met.get("notas", "").split(" Veredicto v2")[0]
            met["notas"] = notas + nota
            with open(ruta_m, "w", encoding="utf-8") as fh:
                json.dump(met, fh, ensure_ascii=False, indent=2)
                fh.write("\n")
            cambios.append((mid, antes, met["veredicto"], por))
    for mid, antes, ahora, por in cambios:
        print(f"{mid}: {antes} → {ahora} ({por})")


if __name__ == "__main__":
    main()
