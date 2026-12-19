"""Modelos de reproducción (B.6): un tramo de una captura real, con crudos y convertidos.

Uso (banco-py):
    python -I herramientas/ajustar_reproduccion.py --escenario reposo \\
        --ajuste <lote>/bme688/quieto/s01 --validacion <lote>/bme688/quieto/s02 \\
        --salida entregas/sensores/bme688/modelos/bme688-reposo-reproduccion-chip-a [--segundos N]

El data.csv del modelo es el tramo [0, segundos] de la sesión de ajuste, con t_s desde 0 y solo las
columnas que la plataforma usa (los registros crudos y los valores convertidos), hasta 2 MB.
Validación (contrato §5.5) contra el mismo tramo de la otra sesión, con las mismas métricas y el
mismo veredicto que ajustar.py; rmse = √media((real − modelo)²) muestra a muestra en el tiempo.
"""

import argparse
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ajustar import CALIBRADO, adev, leer, magnitudes  # noqa: E402
from evaluar_modelo import Modelo  # noqa: E402
from textos import textos  # noqa: E402

import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

EXTRA = {"bme688": ["gas_range"]}   # registros sin magnitud que el modelo de registros usa
LIMITE = 2 * 1024 * 1024


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--escenario", required=True)
    ap.add_argument("--ajuste", required=True)
    ap.add_argument("--validacion", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--segundos", type=float, help="por omisión, lo más largo que quepa en 2 MB")
    ap.add_argument("--nombre-es", help="por omisión, generado (textos.py)")
    ap.add_argument("--nombre-en")
    ap.add_argument("--descripcion-es")
    ap.add_argument("--descripcion-en")
    ap.add_argument("--licencia", default="CC-BY-4.0")
    args = ap.parse_args()

    meta_a, da = leer(args.ajuste)
    meta_v, dv = leer(args.validacion)
    for k in ("sensor", "placa", "chip"):
        if meta_a[k] != meta_v[k]:
            sys.exit(f"ajuste y validación tienen distinto {k}: {meta_a[k]} / {meta_v[k]}")
    args.sensor = meta_a["sensor"]
    mags = magnitudes(args.sensor, meta_a)
    cols = ["t_s"] + [reg for _, _, reg, _, _ in mags] + EXTRA.get(args.sensor, []) + [col for _, col, _, _, _ in mags]
    ta = da["t_s"] - da["t_s"][0]
    cabecera = ",".join(cols) + "\n"
    filas = []
    for k in range(len(ta)):
        fila = [f"{ta[k]:.6f}"]
        for c in cols[1:]:
            v = da[c][k]
            fila.append(str(int(v)) if c.endswith("_raw") or c.startswith("adc_") or c == "gas_range" else f"{v:.6g}")
        filas.append(",".join(fila) + "\n")
    if args.segundos is None:
        # El tramo más largo que cabe en 2 MB (en minutos enteros si pasa de 2 min).
        tam, n = len(cabecera.encode()), 0
        while n < len(filas) and tam + len(filas[n].encode()) <= LIMITE:
            tam += len(filas[n].encode())
            n += 1
        args.segundos = float(ta[n - 1])
        if args.segundos >= 120 and n < len(filas):
            args.segundos = 60 * np.floor(args.segundos / 60)
    sel = ta <= args.segundos
    os.makedirs(args.salida, exist_ok=True)
    ruta_csv = os.path.join(args.salida, "data.csv")
    with open(ruta_csv, "w", encoding="utf-8") as fh:
        fh.write(cabecera)
        fh.writelines(f for f, ok in zip(filas, sel) if ok)
    if os.path.getsize(ruta_csv) > LIMITE:
        sys.exit("data.csv pasa de 2 MB: baja --segundos")
    t = textos("reproduccion", args.sensor, args.escenario, meta_a, min(args.segundos, float(ta[sel][-1])))

    sesion_a = os.path.basename(args.ajuste.rstrip("/"))
    sesion_v = os.path.basename(args.validacion.rstrip("/"))
    modelo = {
        "$schema": "../../../../../packages/pack-schema/schema/sensor-model.schema.json",
        "formato": 1,
        "id": os.path.basename(args.salida.rstrip("/")),
        "sensor": args.sensor,
        "tipo": "reproduccion",
        "nombre": {"es": args.nombre_es or t["nombre"]["es"], "en": args.nombre_en or t["nombre"]["en"]},
        "descripcion": {"es": args.descripcion_es or t["descripcion"]["es"],
                        "en": args.descripcion_en or t["descripcion"]["en"]},
        "origen": {"placa": meta_a["placa"], "chip": meta_a["chip"], "escenario": args.escenario,
                   "capturas": [f"capturas/{args.escenario}/{sesion_a}"],
                   "autores": meta_a["autores"], "licencia": args.licencia},
        "magnitudes": [dict({"nombre": nom, "unidad": uni, "registro": reg, "columna": col},
                            **({"escala_lsb_por_unidad": esc} if esc else {})) for nom, col, reg, uni, esc in mags],
        "calibracion": f"calibracion/{meta_a['chip']}.json" if CALIBRADO[args.sensor] else None,
        "parametros": {"archivo": "data.csv", "columnas": cols[1:], "bucle": True},
    }
    with open(os.path.join(args.salida, "model.json"), "w", encoding="utf-8") as fh:
        json.dump(modelo, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    # Validación: el modelo (evaluar_modelo.py) contra el mismo tramo de la otra sesión.
    eng = Modelo(modelo, csv_texto=open(ruta_csv, encoding="utf-8").read())
    tv = dv["t_s"] - dv["t_s"][0]
    sv = tv <= args.segundos
    tv = tv[sv]
    f = float(len(tv) - 1) / tv[-1]
    m1 = max(int(round(f)), 1)
    por, veredictos = {}, []
    sims = {}
    for nom, col, _, uni, _ in mags:
        real = dv[col][sv]
        sim = np.array([eng.sample(float(t))[nom] for t in tv])
        sims[nom] = sim
        rs = float(np.std(sim) / np.std(real)) if np.std(real) > 0 else None
        ra = float(adev(sim, f, [m1])[0] / adev(real, f, [m1])[0]) if tv[-1] >= 30 else None
        por[nom] = {k: v for k, v in {
            "error_medio": float(f"{np.mean(sim) - np.mean(real):.6g}"),
            "rmse": float(f"{np.sqrt(np.mean((real - sim) ** 2)):.6g}"),
            "razon_sd": round(rs, 4) if rs is not None else None,
            "razon_allan_1s": round(ra, 4) if ra is not None else None}.items() if v is not None}
        razones = [x for x in (rs, ra) if x is not None]
        veredictos.append("bueno" if all(0.8 <= x <= 1.25 for x in razones) else
                          "aceptable" if all(0.6 <= x <= 1.6 for x in razones) else "pobre")
    veredicto = max(veredictos, key=["bueno", "aceptable", "pobre"].index)
    metricas = {
        "validado_con": [f"capturas/{args.escenario}/{sesion_v}"],
        "por_magnitud": por,
        "veredicto": veredicto,
        "notas": (f"Reproducción de los primeros {args.segundos:.0f} s de la sesión {sesion_a}, comparada con el "
                  f"mismo tramo de la sesión {sesion_v} (otra medición en las mismas condiciones). rmse = muestra a "
                  "muestra en el tiempo: mide cuánto cambia el ambiente o el ruido de una sesión a otra, no un error "
                  "de la reproducción. Veredicto: razon_sd y razon_allan_1s entre 0,8 y 1,25 = bueno; entre 0,6 y "
                  "1,6 = aceptable; el del modelo es el de su peor magnitud. Por magnitud: " +
                  ", ".join(f"{m[0]}={v}" for m, v in zip(mags, veredictos)) + "."),
    }
    with open(os.path.join(args.salida, "metricas.json"), "w", encoding="utf-8") as fh:
        json.dump(metricas, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    fig, ax = plt.subplots(len(mags), 1, figsize=(10, 2.2 * len(mags)), squeeze=False)
    paso = max(len(tv) // 4000, 1)
    for i, (nom, col, _, uni, _) in enumerate(mags):
        ax[i, 0].plot(tv[::paso], dv[col][sv][::paso], lw=0.6, label=f"real ({sesion_v})")
        ax[i, 0].plot(tv[::paso], sims[nom][::paso], lw=0.6, alpha=0.8, label=f"reproducción ({sesion_a})")
        ax[i, 0].set_ylabel(f"{nom} [{uni}]")
        ax[i, 0].set_title(f"{nom}: {veredictos[i]}", fontsize=9)
    ax[0, 0].legend(fontsize=8)
    ax[-1, 0].set_xlabel("t [s]")
    fig.suptitle(f"{modelo['id']}: veredicto {veredicto}")
    fig.tight_layout()
    fig.savefig(os.path.join(args.salida, "validacion.png"), dpi=110)
    print(json.dumps({"id": modelo["id"], "veredicto": veredicto, "por_magnitud": por,
                      "bytes_csv": os.path.getsize(ruta_csv)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
