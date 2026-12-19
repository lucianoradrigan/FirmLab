"""Compensación del BMM350 en Python, desde las palabras de la OTP de calibracion/<chip>.json.

Es la misma cuenta del bloque bmm350 de FirmLab (API de Bosch: update_mag_off_sens y
update_default_coefiecents), escrita para que la Parte C tenga una referencia fuera de C.
El chip calcula en float32; aquí se usa float64, así que las diferencias esperadas son del
orden del redondeo de float32 (~1e-3 µT en valores de miles de µT).

Uso como prueba (B.4):  python -I herramientas/bmm350_compensar.py <chip.json> <data.csv> ...
"""

import csv
import json
import sys


def fix_sign(v, bits):
    return v - (1 << bits) if v >= 1 << (bits - 1) else v


def coeficientes(otp):
    """`otp`: la lista de 32 palabras de calibracion/<chip>.json (o un dict {"0x0D": "0x12FE", ...})."""
    o = dict(enumerate(otp)) if isinstance(otp, list) else {int(k, 16): int(v, 16) for k, v in otp.items()}
    off = [fix_sign(o[0x0E] & 0x0FFF, 12),
           fix_sign(((o[0x0E] & 0xF000) >> 4) + (o[0x0F] & 0x00FF), 12),
           fix_sign((o[0x0F] & 0x0F00) + (o[0x10] & 0x00FF), 12),
           fix_sign(o[0x0D] & 0x00FF, 8) / 5.0]
    sens = [fix_sign((o[0x10] & 0xFF00) >> 8, 8) / 256.0,
            fix_sign(o[0x11] & 0x00FF, 8) / 256.0 + 0.01,
            fix_sign((o[0x11] & 0xFF00) >> 8, 8) / 256.0,
            fix_sign((o[0x0D] & 0xFF00) >> 8, 8) / 512.0]
    tco = [fix_sign(o[0x12 + i] & 0x00FF, 8) / 32.0 for i in range(3)]
    tcs = [fix_sign((o[0x12 + i] & 0xFF00) >> 8, 8) / 16384.0 for i in range(3)]
    tcs[2] -= 0.0001
    t0 = fix_sign(o[0x18], 16) / 512.0 + 23.0
    cross = [fix_sign(o[0x15] & 0x00FF, 8) / 800.0, fix_sign((o[0x15] & 0xFF00) >> 8, 8) / 800.0,
             fix_sign(o[0x16] & 0x00FF, 8) / 800.0, fix_sign((o[0x16] & 0xFF00) >> 8, 8) / 800.0]
    return off, sens, tco, tcs, t0, cross


def compensar(c, raw):
    off, sens, tco, tcs, t0, cross = c
    escala = 1000000.0 / 1048576.0
    comun = (1.0 / 1.5) * 0.714607238769531
    v = [raw[0] * escala / (14.55 * 19.46 * comun), raw[1] * escala / (14.55 * 19.46 * comun),
         raw[2] * escala / (9.0 * 31.0 * comun), raw[3] / (0.00204 * comun * 1048576.0) - 25.49]
    for i in range(3):
        v[i] *= 1.0 + sens[i]
        v[i] += off[i]
        v[i] += tco[i] * (v[3] - t0)
        v[i] /= 1.0 + tcs[i] * (v[3] - t0)
    den = 1.0 - cross[1] * cross[0]
    x = (v[0] - cross[0] * v[1]) / den
    y = (v[1] - cross[1] * v[0]) / den
    z = v[2] + (v[0] * (cross[1] * cross[3] - cross[2]) - v[1] * (cross[3] - cross[0] * cross[2])) / den
    t = (1.0 + sens[3]) * v[3] + off[3]
    return [x, y, z, t]


if __name__ == "__main__":
    c = coeficientes(json.load(open(sys.argv[1], encoding="utf-8"))["otp"])
    peor = [0.0] * 4
    n = 0
    for ruta in sys.argv[2:]:
        with open(ruta, encoding="utf-8") as fh:
            for f in csv.DictReader(fh):
                raw = [int(f[k]) for k in ("mag_x_raw", "mag_y_raw", "mag_z_raw", "temp_raw")]
                placa = [float(f[k]) for k in ("mag_x_ut", "mag_y_ut", "mag_z_ut", "temp_c")]
                py = compensar(c, raw)
                peor = [max(p, abs(a - b)) for p, a, b in zip(peor, py, placa)]
                n += 1
    print(json.dumps({"filas": n, "max_dif": dict(zip(["x_ut", "y_ut", "z_ut", "t_c"], peor))}))
