"""Resume la salida del comando «tiempos» del diagnóstico en un archivo por sensor y chip.

Uso (banco-py):
    python -I herramientas/resumir_tiempos.py <log del diagnóstico> --placa <id> --chip chip-a \\
        [--base entregas/sensores]

Escribe <base>/<sensor>/tiempos/<chip>.json (formato 2, contrato v2): por cada paso, con el id que usa
la simulación, cuántas repeticiones, la mediana, p10, p90, el mínimo y el máximo en ms, y cuántas lecturas falló el bus mientras se esperaba (un chip que no
contesta tras un reinicio no hace ACK). Es lo que la simulación tiene que imitar para que un
driver que funciona en FirmLab funcione igual en la placa: los tiempos de espera reales y el
comportamiento de los avisos de dato listo.
"""

import argparse
import datetime
import json
import os
import re
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perfil  # noqa: E402

LINEA = re.compile(r"(?:DIAG )?t sensor=(\w+) paso=(\w+)(.*)$")

# Qué significa cada paso, para quien lea el archivo sin el firmware a mano.
QUE = {
    ("bmi270", "reinicio_a_chip_id"): "CMD 0x7E = 0xB6 → la primera lectura de CHIP_ID (0x00) que da 0x24; antes, el chip no hace ACK",
    ("bmi270", "init_ctrl_a_init_ok"): "INIT_CTRL 0x59 = 1, con el archivo de configuración cargado → INTERNAL_STATUS 0x21 = 0x01 (init_ok); antes lee 0x00",
    ("bmi270", "encendido_a_drdy"): "PWR_CTRL 0x7D = 0x0E (100 Hz, rendimiento) → STATUS 0x03 drdy_acc (bit 7), drdy_gyr (bit 6) y el primer giro distinto de 0",
    ("bmi270", "periodo_drdy"): "tiempo medio entre datos nuevos a 100 Hz; drdy_se_borra_al_leer: leer 0x0C–0x17 borra drdy_acc",
    ("bmm350", "reinicio_a_chip_id"): "CMD 0x7E = 0xB6 → la primera lectura de CHIP_ID que da 0x33; antes, el chip no hace ACK",
    ("bmm350", "otp_palabra"): "OTP_CMD 0x50 = 0x20 | palabra → OTP_STATUS 0x55 bit 0 (cmd_done)",
    ("bmm350", "bit_reset"): "PMU_CMD 0x06 = 0x07 (reinicio de bit) → PMU_CMD_STATUS_0 0x07 bit 0 (ocupado) en 0",
    ("bmm350", "flux_guide_reset"): "PMU_CMD 0x06 = 0x05 (flux guide reset) → PMU_CMD_STATUS_0 0x07 bit 0 en 0",
    ("bmm350", "normal_a_drdy"): "PMU_CMD 0x06 = 0x01 (modo normal, 100 Hz, sin promedio) → INT_STATUS 0x30 drdy (bit 2)",
    ("bmm350", "periodo_drdy"): "tiempo medio entre datos nuevos a 100 Hz; drdy_se_borra_al_leer: leer 0x31–0x3C borra drdy",
    ("bme688", "reinicio_a_chip_id"): "0xE0 = 0xB6 → la primera lectura de chip_id 0xD0 que da 0x61",
    ("bme688", "forzado_a_new_data"): "ctrl_meas 0x74 modo forzado (os_t ×2, os_p ×4, os_h ×1) → meas_status_0 0x1D new_data (bit 7); con el calefactor a 300 °C por 100 ms o sin él",
}


def numeros(resto):
    return {k: (int(v) if re.fullmatch(r"-?\d+", v) else v) for k, v in re.findall(r"(\w+)=(\S+)", resto)}


def resumen(valores):
    v = [x for x in valores if isinstance(x, int) and x >= 0]
    if not v:
        return {"n": 0}
    return {"n": len(v), "min_us": min(v), "mediana_us": int(statistics.median(v)), "max_us": max(v)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("log")
    ap.add_argument("--placa", required=True)
    ap.add_argument("--chip", required=True)
    ap.add_argument("--base", default="entregas/sensores")
    ap.add_argument("--autores", default="Luciano Radrigan")
    ap.add_argument("--licencia", default="CC-BY-4.0")
    ap.add_argument("--atribucion", default="Medido por Luciano Radrigan en una IM-V2 de InertialMetrics")
    args = ap.parse_args()
    prf = perfil.cargar(args.placa)

    filas = {}
    for linea in open(args.log, encoding="utf-8"):
        m = LINEA.search(linea.strip())
        if m:
            s, paso, resto = m.groups()
            n = numeros(resto)
            clave = (s, paso if "calefactor" not in n else f"{paso}_calefactor_{n['calefactor']}")
            filas.setdefault(clave, []).append(n)
    if not filas:
        sys.exit("el log no tiene líneas de «tiempos»")

    fecha = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    por_sensor = {}
    for (s, paso), ns in sorted(filas.items()):
        for p in pasos_v2(s, paso, ns):
            por_sensor.setdefault(s, []).append(p)

    for s, pasos in por_sensor.items():
        out = {
            "$schema": "../../../../packages/pack-schema/schema/sensor-timing.schema.json",
            "formato": 2,
            "sensor": s,
            "chip": args.chip,
            "placa": prf["id"],
            "fecha": fecha,
            "metodo": ("firmware/diagnostico, comando «tiempos»: cada paso se repite 10 veces; se sondea el registro "
                       "con el bus I²C a 400 kHz y 20 µs entre lecturas, así que cada tiempo tiene una resolución de "
                       "~0,1 ms. «tiempo» es desde la escritura de la orden hasta la primera lectura que la ve cumplida. "
                       "p10 y p90 interpolan entre las muestras ordenadas."),
            "pasos": sorted(pasos, key=lambda p: p["id"]),
            "autores": [a.strip() for a in args.autores.split(",")],
            "licencia": args.licencia,
            "atribucion": args.atribucion,
        }
        dest = os.path.join(args.base, s, "tiempos", f"{args.chip}.json")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        print(dest)


def percentil(v, q):
    """Interpolación lineal entre las muestras ordenadas (la de numpy por omisión)."""
    v = sorted(v)
    pos = (len(v) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (pos - lo)


def ms(us):
    return round(us / 1000, 3)


def paso_v2(id_, que, valores, condiciones, ns, nack=None, borra=False, notas=None):
    v = [x for x in valores if isinstance(x, int) and x >= 0]
    p = {
        "id": id_,
        "que": que,
        "mediana_ms": ms(statistics.median(v)),
        "p10_ms": ms(percentil(v, 0.1)),
        "p90_ms": ms(percentil(v, 0.9)),
        "min_ms": ms(min(v)),
        "max_ms": ms(max(v)),
        "n": len(v),
        "condiciones": condiciones,
    }
    errores = [n["errores_bus"] for n in ns if "errores_bus" in n]
    p["nack"] = bool(errores and max(errores) > 0) if nack is None else nack
    if errores:
        p["lecturas_sin_ack"] = {"min": min(errores), "max": max(errores)}
    p["borra_al_leer"] = borra
    if notas:
        p["notas"] = notas
    return p


# Contrato v2: el id de cada paso, como lo usa la simulación (sim-core) y el reporte de fidelidad.
def pasos_v2(s, paso, ns):
    bus = {"bus_hz": 400000}
    col = lambda c: [n.get(c) for n in ns]
    base = paso.split("_calefactor_")[0]
    que = QUE.get((s, base), "")
    if paso == "reinicio_a_chip_id":
        return [paso_v2("reset_a_respuesta", que, col("us"), bus, ns)]
    if s == "bmi270" and paso == "init_ctrl_a_init_ok":
        return [
            paso_v2("init_ok", que, col("us"), bus, ns),
            paso_v2("subida_config", "los 8192 bytes del archivo de configuración en INIT_DATA 0x5E, en ráfagas, a 400 kHz",
                    col("carga_us"), bus, []),
        ]
    if s == "bmi270" and paso == "encendido_a_drdy":
        c = {**bus, "odr_hz": 100, "config": "PWR_CTRL 0x0E, filtro en modo rendimiento"}
        return [
            paso_v2("primer_dato_acc", que, col("us_acc"), c, []),
            paso_v2("primer_dato_gyr", que, col("us_gyr"), c, []),
            paso_v2("primer_giro_distinto_de_0", que, col("us_giro_distinto_de_0"), c, []),
        ]
    if paso == "periodo_drdy":
        borra = all(n.get("drdy_se_borra_al_leer") == 1 for n in ns)
        return [paso_v2("periodo_drdy", que, col("us"), {**bus, "odr_hz": 100}, ns, borra=borra)]
    if s == "bme688" and paso.startswith("forzado_a_new_data"):
        calor = int(paso.rsplit("_", 1)[1])
        c = {**bus, "config": "os_t ×2, os_p ×4, os_h ×1"}
        if calor:
            estables = [n.get("calor_estable") for n in ns]
            return [paso_v2("medicion_forzada_con_calentador", que, col("us"), {**c, "calefactor_c": calor, "calefactor_ms": 100}, ns,
                            notas=f"heat_stab_r en las {len(estables)} repeticiones: {estables}; la primera tras iniciar da 0")]
        return [paso_v2("medicion_forzada_sin_calentador", que, col("us"), c, ns)]
    if s == "bmm350" and paso == "normal_a_drdy":
        return [paso_v2("normal_a_drdy", que, col("us"), {**bus, "odr_hz": 100, "config": "sin promedio"}, ns)]
    return [paso_v2(paso, que, col("us"), bus, ns)]


if __name__ == "__main__":
    main()
