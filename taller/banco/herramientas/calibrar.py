"""Lee la calibración de fábrica del BME688 y del BMM350 con firmware/captura (B.4).

Uso (dentro de banco-py, con el puerto confirmado):
    python -I herramientas/calibrar.py --placa <id> --puerto <puerto> --chip chip-a [--base entregas/sensores]

La placa tiene que tener el firmware de captura compilado para ella (herramientas/compilar.py).

Escribe <base>/bme688/calibracion/<chip>.json y <base>/bmm350/calibracion/<chip>.json.

- BME688: los coeficientes con los mismos nombres que BME688_CALIBRATION de sim-core (t1…g3,
  resHeatVal, resHeatRange), más los bytes crudos de 0x8A..0xA0, 0xE1..0xEE y 0x00..0x02.
- BMM350: solo las palabras de la OTP que usa la compensación (0x0D..0x18) y los coeficientes
  que salen de ellas, como los calcula el bloque (API de Bosch, update_mag_off_sens). Las demás
  palabras de la OTP no se guardan: pueden identificar al chip.
"""

import argparse
import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import contrato_v2  # noqa: E402
import perfil  # noqa: E402
from capturar import Placa  # noqa: E402

NOMBRES_BME688 = {  # nombre del firmware → nombre de sim-core
    "t1": "t1", "t2": "t2", "t3": "t3",
    "p1": "p1", "p2": "p2", "p3": "p3", "p4": "p4", "p5": "p5", "p6": "p6", "p7": "p7",
    "p8": "p8", "p9": "p9", "p10": "p10",
    "h1": "h1", "h2": "h2", "h3": "h3", "h4": "h4", "h5": "h5", "h6": "h6", "h7": "h7",
    "g1": "g1", "g2": "g2", "g3": "g3",
    "res_heat_val": "resHeatVal", "res_heat_range": "resHeatRange",
}
PALABRAS_BMM350 = range(0x0D, 0x19)


def pares(linea):
    return dict(p.split("=", 1) for p in linea.split() if "=" in p)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--placa", required=True, help="id de un perfil en placas/")
    ap.add_argument("--puerto", required=True)
    ap.add_argument("--chip", required=True, help="nombre neutro del chip físico: chip-a, chip-b… (uno nuevo por placa)")
    ap.add_argument("--base", default="entregas/sensores")
    ap.add_argument("--autores", default="Luciano Radrigan")
    ap.add_argument("--licencia", default="CC-BY-4.0")
    args = ap.parse_args()
    fecha = datetime.datetime.now().astimezone().isoformat(timespec="seconds")

    try:
        prf = perfil.cargar(args.placa)
    except perfil.PerfilInvalido as e:
        sys.exit(str(e))
    placa = Placa(args.puerto, perfil.baudios(prf))
    info = " ".join(placa.comando("INFO"))
    if f"placa={prf['id']}" not in info:
        sys.exit(f"el firmware de la placa no es el de captura para {prf['id']}: {info[:120]}")
    placa.comando("STOP")

    # BME688
    lineas = placa.comando("CAL bme688")
    if not lineas[-1].startswith("OK"):
        sys.exit(f"CAL bme688: {lineas[-1]}")
    crudo, coef = {}, {}
    for l in lineas:
        m = re.match(r"# cal bme688 (r[0-9A-F_]+)=([0-9A-F]+)$", l)
        if m:
            crudo[m.group(1)] = m.group(2)
        elif l.startswith("# cal bme688 t1="):
            coef = {NOMBRES_BME688[k]: int(v) for k, v in pares(l[len("# cal bme688 "):]).items()}
        elif l.startswith("# cal bme688 direccion="):
            direccion = pares(l)["direccion"]
    # Contrato v2 (D1): los bytes tal como se leyeron y los coeficientes decodificados (contrato_v2.py).
    regs = {}
    for base, clave in ((0x8A, "r8A_A0"), (0xE1, "rE1_EE"), (0x00, "r00_02")):
        datos = bytes.fromhex(crudo[clave])
        for k, b in enumerate(datos):
            if base == 0x00 and k == 1:
                continue  # 0x01 no es calibración
            regs[f"0x{base + k:02x}"] = b
    autores = [a.strip() for a in args.autores.split(",")]
    bme = contrato_v2.calibracion(
        "bme688", args.chip, "nvm", {int(k, 16): v for k, v in regs.items()},
        f"NVM del chip real ({prf['nombre']}, dirección I2C {direccion}), leída con firmware/captura del banco el {fecha[:10]}: bytes de 0x8A-0xA0, 0xE1-0xEE, 0x00 y 0x02.",
        autores, args.licencia)

    # BMM350
    lineas = placa.comando("CAL bmm350")
    if not lineas[-1].startswith("OK"):
        sys.exit(f"CAL bmm350: {lineas[-1]}")
    otp, deriv = [], {}
    for l in lineas:
        if l.startswith("# cal bmm350 otp="):
            otp = [int(x, 16) for x in l.split("=", 1)[1].split(",")]
        elif l.startswith("# cal bmm350 offset="):
            deriv = {k: [float(x) for x in v.split(",")] for k, v in pares(l[len("# cal bmm350 "):]).items()}
        elif l.startswith("# cal bmm350 direccion="):
            dir_mag = pares(l)["direccion"]
    if len(otp) != 32:
        sys.exit("OTP incompleta")
    # Solo se publican las palabras que usa la compensación (0x0D..0x18): las demás pueden
    # identificar al chip y ni el bloque ni sim-core las usan.
    bmm = contrato_v2.calibracion(
        "bmm350", args.chip, "otp", {w: otp[w] for w in sorted(PALABRAS_BMM350)},
        f"OTP del chip real ({prf['nombre']}, dirección I2C {dir_mag}), leída con firmware/captura del banco el {fecha[:10]}. Solo las palabras 0x0D-0x18, las que usa la compensación de Bosch: las demás pueden identificar al chip.",
        autores, args.licencia)

    for s, datos in (("bme688", bme), ("bmm350", bmm)):
        carpeta = os.path.join(args.base, s, "calibracion")
        os.makedirs(carpeta, exist_ok=True)
        ruta = os.path.join(carpeta, f"{args.chip}.json")
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(datos, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        print(f"{s}: {ruta}")


if __name__ == "__main__":
    main()
