"""Ajuste y validación de modelos ruido-deriva (B.6), con la sesión de ajuste y otra de validación.

Uso (banco-py):
    python -I herramientas/ajustar.py --escenario quieto \\
        --ajuste crudo/lote/bmi270/quieto/s01 --validacion crudo/lote/bmi270/quieto/s02 \\
        --salida entregas/sensores/bmi270/modelos/bmi270-quieto-chip-a

El sensor, la placa y el chip salen del meta.json de las capturas (y tienen que coincidir); el
nombre y la descripción se generan (textos.py) si no se dan.

AJUSTE, por magnitud (x = el valor convertido de la captura de ajuste):
- sesgo: la media, solo donde el valor verdadero se conoce (el giro quieto = 0 dps, despreciando la
  rotación de la Tierra, 0,004 dps). En las demás magnitudes el valor verdadero no se sabe sin otra
  referencia (la mesa puede estar inclinada; el campo y el ambiente no se conocen): sesgo 0.
- paseo_aleatorio_sd (por √s): de la varianza de Allan, ajustada por mínimos cuadrados no negativos
  (error relativo) a AVAR(τ) = A/τ + C·τ en τ ≥ 10 muestras; C = K²/3, K = paseo_aleatorio_sd.
- ruido_blanco_sd y ar1_phi: del residuo después de quitar una media móvil de 10 s (que se lleva el
  paseo): desviación estándar y correlación entre muestras consecutivas.
- coef_temperatura: no se estima (en una captura quieta de 20 min la temperatura cambia < 0,5 °C).

VALIDACIÓN (contrato §5.5), contra la otra sesión, con el modelo corriendo en evaluar_modelo.py
(semilla 1) a los mismos instantes y con la base = la media de la sesión de ajuste:
- error_medio = media(modelo) − media(real);
- rmse = √media((real − (base + sesgo))²): el error de usar el valor del modelo sin ruido;
- razon_sd = sd(modelo) / sd(real);
- razon_allan_1s = ADEV(1 s) del modelo / ADEV(1 s) real (solo si la sesión dura ≥ 30 s).
VEREDICTO (uno solo para todo el banco; el mismo que la Parte A dejó provisional): bueno si
razon_sd y razon_allan_1s están entre 0,8 y 1,25; aceptable entre 0,6 y 1,6; si no, pobre. El
del modelo es el de su peor magnitud.
"""

import argparse
import json
import os
import sys

import numpy as np
from scipy.optimize import nnls

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from evaluar_modelo import Modelo  # noqa: E402
from textos import textos  # noqa: E402

import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

# magnitud de la plataforma → (columna convertida, registro crudo, unidad, escala LSB por unidad).
# La escala del BMI270 depende del rango de la captura ("acc"/"gyr": ver magnitudes()); los demás
# convierten con la calibración del chip (None).
MAGNITUDES = {
    "bmi270": [("acc_x", "acc_x_g", "acc_x_raw", "g", "acc"), ("acc_y", "acc_y_g", "acc_y_raw", "g", "acc"),
               ("acc_z", "acc_z_g", "acc_z_raw", "g", "acc"), ("gyr_x", "gyr_x_dps", "gyr_x_raw", "dps", "gyr"),
               ("gyr_y", "gyr_y_dps", "gyr_y_raw", "dps", "gyr"), ("gyr_z", "gyr_z_dps", "gyr_z_raw", "dps", "gyr")],
    "bmm350": [("mag_x", "mag_x_ut", "mag_x_raw", "µT", None), ("mag_y", "mag_y_ut", "mag_y_raw", "µT", None),
               ("mag_z", "mag_z_ut", "mag_z_raw", "µT", None), ("temp", "temp_c", "temp_raw", "°C", None)],
    "bme688": [("temp", "temp_c", "adc_temp", "°C", None), ("press", "press_hpa", "adc_press", "hPa", None),
               ("hum", "hum_pct", "adc_hum", "%RH", None)],
}
SESGO_CONOCIDO = {"gyr_x": 0.0, "gyr_y": 0.0, "gyr_z": 0.0}
CALIBRADO = {"bmi270": False, "bmm350": True, "bme688": True}


def magnitudes(sensor, meta):
    """Las magnitudes del sensor con la escala de esta captura (int16 a fondo de escala)."""
    cfg = meta.get("config", {})
    escala = {"acc": 32768 / cfg["acc_rango_g"], "gyr": 32768 / cfg["gyr_rango_dps"]} if sensor == "bmi270" else {}
    return [(n, c, r, u, round(escala[e], 6) if e else None) for n, c, r, u, e in MAGNITUDES[sensor]]


def leer(carpeta):
    meta = json.load(open(os.path.join(carpeta, "meta.json"), encoding="utf-8"))
    d = np.genfromtxt(os.path.join(carpeta, "data.csv"), delimiter=",", names=True)
    return meta, d


def adev(x, f, ms):
    """Desviación de Allan con solapamiento, para promedios de m muestras."""
    c = np.concatenate([[0.0], np.cumsum(x)])
    out = []
    for m in ms:
        if 2 * m >= len(x):
            out.append(np.nan)
            continue
        prom = (c[m:] - c[:-m]) / m
        d = prom[m:] - prom[:-m]
        out.append(np.sqrt(0.5 * np.mean(d * d)))
    return np.array(out)


def grilla(n, f):
    ms = np.unique(np.round(np.logspace(0, np.log10(max(n // 9, 2)), 40)).astype(int))
    return ms, ms / f


def ajustar_magnitud(x, f, nombre):
    ms, taus = grilla(len(x), f)
    a = adev(x, f, ms)
    ok = (ms >= 10) & np.isfinite(a)
    # Solo los términos que el motor sabe generar: ruido (A/τ) y paseo aleatorio (C·τ). Una meseta
    # de Allan (inestabilidad del sesgo) no tiene término en el motor: queda repartida entre los dos,
    # para que la curva larga del modelo no quede por debajo de la real.
    A = np.vstack([1 / taus[ok], taus[ok]]).T
    pesos = 1 / np.maximum(a[ok] ** 2, 1e-300)            # error relativo, no absoluto
    coef, _ = nnls(A * pesos[:, None], a[ok] ** 2 * pesos)
    paseo = float(np.sqrt(3 * coef[1]))
    w = max(int(round(10 * f)), 3)
    media = np.convolve(x, np.ones(w) / w, mode="same")
    r = (x - media)[w:-w]
    sd = float(np.std(r) * np.sqrt(w / (w - 1)))
    phi = float(np.corrcoef(r[:-1], r[1:])[0, 1]) if sd > 0 else 0.0
    phi = min(max(phi, 0.0), 0.999)
    return {"sesgo": float(np.mean(x) - SESGO_CONOCIDO[nombre]) if nombre in SESGO_CONOCIDO else 0.0,
            "ruido_blanco_sd": sd, "ar1_phi": phi, "paseo_aleatorio_sd": paseo}


def redondear(p):
    return {k: float(f"{v:.6g}") for k, v in p.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--escenario", required=True, help="el del contrato (quieto, reposo…)")
    ap.add_argument("--ajuste", required=True)
    ap.add_argument("--validacion", required=True)
    ap.add_argument("--salida", required=True)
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
    f = float(meta_a["frecuencia_medida_hz"])
    mags = magnitudes(args.sensor, meta_a)
    t = textos("ruido-deriva", args.sensor, args.escenario, meta_a)
    params = {nom: redondear(ajustar_magnitud(da[col], f, nom)) for nom, col, _, _, _ in mags}
    sesion_a = os.path.basename(args.ajuste.rstrip("/"))
    sesion_v = os.path.basename(args.validacion.rstrip("/"))
    modelo = {
        "$schema": "../../../../../packages/pack-schema/schema/sensor-model.schema.json",
        "formato": 1,
        "id": os.path.basename(args.salida.rstrip("/")),
        "sensor": args.sensor,
        "tipo": "ruido-deriva",
        "nombre": {"es": args.nombre_es or t["nombre"]["es"], "en": args.nombre_en or t["nombre"]["en"]},
        "descripcion": {"es": args.descripcion_es or t["descripcion"]["es"],
                        "en": args.descripcion_en or t["descripcion"]["en"]},
        "origen": {"placa": meta_a["placa"], "chip": meta_a["chip"], "escenario": args.escenario,
                   "capturas": [f"capturas/{args.escenario}/{sesion_a}"],
                   "autores": meta_a["autores"], "licencia": args.licencia},
        "magnitudes": [dict({"nombre": nom, "unidad": uni, "registro": reg},
                            **({"escala_lsb_por_unidad": esc} if esc else {})) for nom, _, reg, uni, esc in mags],
        "calibracion": f"calibracion/{meta_a['chip']}.json" if CALIBRADO[args.sensor] else None,
        "parametros": {"frecuencia_hz": round(f, 4), "magnitudes": params},
    }

    # Validación con la otra sesión.
    base = {nom: float(np.mean(da[col])) - params[nom]["sesgo"] for nom, col, _, _, _ in mags}
    eng = Modelo(modelo, semilla=1)
    eng.set_base(base)
    tv = dv["t_s"] - dv["t_s"][0]
    sim = {nom: np.empty(len(tv)) for nom, *_ in mags}
    for k, t in enumerate(tv):
        s = eng.sample(float(t))
        for nom in sim:
            sim[nom][k] = s[nom]
    fv = float(meta_v["frecuencia_medida_hz"])
    m1 = max(int(round(fv)), 1)
    por, veredictos = {}, []
    for nom, col, _, uni, _ in mags:
        real = dv[col]
        sd_r, sd_m = float(np.std(real)), float(np.std(sim[nom]))
        ra = None
        if tv[-1] >= 30:
            ra = float(adev(sim[nom], fv, [m1])[0] / adev(real, fv, [m1])[0])
        rs = sd_m / sd_r if sd_r > 0 else None
        por[nom] = {"error_medio": float(f"{np.mean(sim[nom]) - np.mean(real):.6g}"),
                    "rmse": float(f"{np.sqrt(np.mean((real - (base[nom] + params[nom]['sesgo'])) ** 2)):.6g}"),
                    "razon_sd": round(rs, 4) if rs is not None else None,
                    "razon_allan_1s": round(ra, 4) if ra is not None else None}
        razones = [x for x in (rs, ra) if x is not None]
        if all(0.8 <= x <= 1.25 for x in razones):
            veredictos.append("bueno")
        elif all(0.6 <= x <= 1.6 for x in razones):
            veredictos.append("aceptable")
        else:
            veredictos.append("pobre")
    orden = ["bueno", "aceptable", "pobre"]
    veredicto = max(veredictos, key=orden.index)
    por = {k: {kk: vv for kk, vv in v.items() if vv is not None} for k, v in por.items()}
    metricas = {
        "validado_con": [f"capturas/{args.escenario}/{sesion_v}"],
        "por_magnitud": por,
        "veredicto": veredicto,
        "notas": ("Modelo ajustado con la sesión " + sesion_a + " y validado con la sesión " + sesion_v +
                  ", que no se usó para ajustar. El modelo corre con semilla 1 a los mismos instantes, con la "
                  "media de la sesión de ajuste como valor. rmse = error de usar ese valor sin ruido. "
                  "Veredicto: razon_sd y razon_allan_1s entre 0,8 y 1,25 = bueno; entre 0,6 y 1,6 = "
                  "aceptable; el del modelo es el de su peor magnitud. Por magnitud: " +
                  ", ".join(f"{m[0]}={v}" for m, v in zip(mags, veredictos)) + "."),
    }

    os.makedirs(args.salida, exist_ok=True)
    with open(os.path.join(args.salida, "model.json"), "w", encoding="utf-8") as fh:
        json.dump(modelo, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    with open(os.path.join(args.salida, "metricas.json"), "w", encoding="utf-8") as fh:
        json.dump(metricas, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    # validacion.png: serie real frente a modelo, y su desviación de Allan.
    n = len(mags)
    fig, ax = plt.subplots(n, 2, figsize=(12, 2.4 * n), squeeze=False)
    paso = max(len(tv) // 4000, 1)
    ms, taus = grilla(len(tv), fv)
    for i, (nom, col, _, uni, _) in enumerate(mags):
        ax[i, 0].plot(tv[::paso], dv[col][::paso], lw=0.6, label=f"real ({sesion_v})")
        ax[i, 0].plot(tv[::paso], sim[nom][::paso], lw=0.6, alpha=0.8, label="modelo (semilla 1)")
        ax[i, 0].set_ylabel(f"{nom} [{uni}]")
        ax[i, 1].loglog(taus, adev(dv[col], fv, ms), "o-", ms=3, label="real")
        ax[i, 1].loglog(taus, adev(sim[nom], fv, ms), "s-", ms=3, label="modelo")
        ax[i, 1].set_ylabel(f"ADEV [{uni}]")
        ax[i, 1].set_title(f"{nom}: {veredictos[i]}", fontsize=9)
    ax[0, 0].legend(fontsize=8)
    ax[0, 1].legend(fontsize=8)
    ax[-1, 0].set_xlabel("t [s]")
    ax[-1, 1].set_xlabel("τ [s]")
    fig.suptitle(f"{modelo['id']}: veredicto {veredicto}")
    fig.tight_layout()
    fig.savefig(os.path.join(args.salida, "validacion.png"), dpi=110)
    print(json.dumps({"id": modelo["id"], "veredicto": veredicto, "por_magnitud": por,
                      "parametros": params}, ensure_ascii=False))


if __name__ == "__main__":
    main()
