"""Captura con firmware/captura de cualquier placa con perfil: guarda data.csv y meta.json según
el contrato (§5.2, §5.3).

La placa tiene que tener el firmware de captura compilado para ella
(herramientas/compilar.py --firmware captura --placa <id>); el script lo comprueba con INFO.
De su perfil (placas/<id>/placa.json) salen los baudios de la consola, los sensores y la
frecuencia del I²C, si no se dan.

Uso (dentro de banco-py, con el puerto confirmado pasado con --device y /etc/localtime montado):

    python -I herramientas/capturar.py --placa <id> --puerto <puerto> [--sensores bmi270,bme688] \\
        --escenario quieto --sesion s01 --duracion 1200 \\
        --cfg "bmi270 odr=100 acc=8 gyr=500" --cfg "bme688 periodo_ms=3000" \\
        --condiciones "sobre la mesa de madera, sin vibración" \\
        [--eventos-programados 60,120,180 --etiqueta-eventos soplido] [--inicio-en HH:MM:SS]

Escribe, por cada sensor, en <base>/<sensor>/<escenario>/<sesion>/ (base: crudo/<placa>):
    data.csv     t_s (reloj de la placa, s desde START), seq, registros crudos y valores convertidos
    meta.json    formato 1 del contrato, con huecos, eventos y la configuración usada
y además <base>/_flujos/<escenario>-<sesion>.txt con todas las líneas tal como llegaron.

Los eventos que no se pueden marcar en vivo se programan: el dueño actúa a los segundos dados
(contados desde START, que el script anuncia con la hora del reloj). Después, la B.5 los afina
con los datos y guarda las dos cosas.
"""

import argparse
import csv
import datetime
import json
import os
import re
import sys
import time

import serial

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perfil  # noqa: E402

VERSION_FIRMWARE = "banco-captura-2"
SENSORES = ("bmi270", "bmm350", "bme688")
PREFIJO = {"I": "bmi270", "M": "bmm350", "E": "bme688"}

COLUMNAS = {
    "bmi270": {
        "t_s": "s", "seq": "1",
        "acc_x_raw": "LSB", "acc_y_raw": "LSB", "acc_z_raw": "LSB",
        "gyr_x_raw": "LSB", "gyr_y_raw": "LSB", "gyr_z_raw": "LSB",
        "acc_x_g": "g", "acc_y_g": "g", "acc_z_g": "g",
        "gyr_x_dps": "dps", "gyr_y_dps": "dps", "gyr_z_dps": "dps",
    },
    "bmm350": {
        "t_s": "s", "seq": "1",
        "mag_x_raw": "LSB", "mag_y_raw": "LSB", "mag_z_raw": "LSB", "temp_raw": "LSB",
        "mag_x_ut": "µT", "mag_y_ut": "µT", "mag_z_ut": "µT", "temp_c": "°C",
    },
    "bme688": {
        "t_s": "s", "seq": "1",
        "adc_temp": "LSB", "adc_press": "LSB", "adc_hum": "LSB", "adc_gas": "LSB",
        "gas_range": "1", "gas_valid": "1", "heat_stab": "1",
        "temp_c": "°C", "press_hpa": "hPa", "hum_pct": "%RH", "gas_ohm": "ohm",
    },
}

MAC = re.compile(r"([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}")


def leer_info(lineas):
    """Las líneas '# info ...' del firmware → dict de configuración por sensor."""
    cfg = {}
    for l in lineas:
        m = re.match(r"# info (\S+) (.*)", l)
        if not m:
            continue
        clave, resto = m.groups()
        pares = dict(p.split("=", 1) for p in resto.split() if "=" in p)
        cfg[clave] = {k: (int(v) if re.fullmatch(r"-?\d+", v) else v) for k, v in pares.items()}
    return cfg


class Placa:
    def __init__(self, puerto, baudios=115200):
        # Por USB-Serial/JTAG los baudios no importan; por UART tienen que ser los del perfil.
        self.p = serial.Serial(puerto, baudios, timeout=0.2)
        # Abrir el puerto puede reiniciar la placa: esperar a que quede callada.
        callada, tope = time.monotonic(), time.monotonic() + 20
        while time.monotonic() < tope and time.monotonic() - callada < 2.0:
            if self.p.readline():
                callada = time.monotonic()
        self.p.reset_input_buffer()

    def linea(self):
        crudo = self.p.readline()
        return MAC.sub("<mac>", crudo.decode("utf-8", "replace").strip()) if crudo else ""

    def comando(self, texto, fin=("OK", "ERR"), tope=10.0):
        self.p.write((texto + "\n").encode())
        self.p.flush()
        salida, t = [], time.monotonic() + tope
        while time.monotonic() < t:
            l = self.linea()
            if not l:
                continue
            salida.append(l)
            if l.startswith(fin):
                return salida
        raise RuntimeError(f"sin respuesta a '{texto}': {salida[-5:]}")


def convertir(sensor, campos, cfg):
    """Una línea de datos → la fila de data.csv (t_s, seq, crudos y convertidos)."""
    seq, t_us = int(campos[0]), int(campos[1])
    v = campos[2:]
    t_s = f"{t_us / 1e6:.6f}"
    if sensor == "bmi270":
        crudo = [int(x) for x in v]
        # Igual que el bloque bmi270: valor = crudo · rango / 32768 (4096 LSB/g a ±8 g).
        acc = [f"{x * cfg['acc'] / 32768:.6f}" for x in crudo[:3]]
        gyr = [f"{x * cfg['gyr'] / 32768:.5f}" for x in crudo[3:]]
        return [t_s, seq, *crudo, *acc, *gyr]
    if sensor == "bmm350":
        return [t_s, seq, *[int(x) for x in v[:4]], *v[4:8]]
    # bme688: t_cc → °C, p_pa → hPa, h_mpct → %RH; el resto como llegó.
    t_adc, p_adc, h_adc, g_adc, g_rango, g_valido, estable, t_cc, p_pa, h_mpct, g_ohm = v
    return [t_s, seq, t_adc, p_adc, h_adc, g_adc, g_rango, g_valido, estable,
            f"{int(t_cc) / 100:.2f}", f"{int(p_pa) / 100:.2f}", f"{int(h_mpct) / 1000:.3f}", g_ohm]


def huecos(sensor, filas, periodo_s):
    """Saltos en seq (BMI270 y BME688) o en el tiempo (BMM350, que no tiene FIFO)."""
    out = []
    for a, b in zip(filas, filas[1:]):
        if b[1] != a[1] + 1:
            out.append({"desde_t_s": float(a[0]), "hasta_t_s": float(b[0]), "tipo": "seq",
                        "faltan": b[1] - a[1] - 1})
        elif sensor == "bmm350" and periodo_s and float(b[0]) - float(a[0]) > 1.5 * periodo_s:
            out.append({"desde_t_s": float(a[0]), "hasta_t_s": float(b[0]), "tipo": "tiempo",
                        "faltan_aprox": round((float(b[0]) - float(a[0])) / periodo_s) - 1})
    return out


def escribir(base, placa, sensores, cfg, filas, estados, eventos, fecha, *, escenario, sesion, chip, i2c_hz,
             condiciones="", autores="Luciano Radrigan", licencia="pendiente", descripcion="", origen=None):
    """filas (por sensor, ya convertidas), estados (líneas S,) y eventos → data.csv y meta.json por sensor
    en <base>/<sensor>/<escenario>/<sesion>/. La usan capturar.py y importar_captura_web.py."""
    ultimo = estados[-1] if estados else [0, 0, 0, 0]
    for s in sensores:
        f = filas[s]
        c = cfg.get(s, {})
        if s == "bmi270":
            nominal = c.get("odr")
            config = {"odr_hz": c.get("odr"), "acc_rango_g": c.get("acc"), "gyr_rango_dps": c.get("gyr"),
                      "fifo": "sin encabezado, giro + acelerómetro"}
        elif s == "bmm350":
            nominal = c.get("odr_mhz", 0) / 1000
            config = {"odr_hz": nominal, "promedio": c.get("avg")}
        else:
            nominal = 1000 / c.get("periodo_ms", 1000)
            config = {"periodo_ms": c.get("periodo_ms"), "calefactor_c": c.get("calor_c"),
                      "calefactor_ms": c.get("calor_ms"), "os_t": c.get("os_t"), "os_p": c.get("os_p"),
                      "os_h": c.get("os_h"), "modo": "forzado"}
        config["i2c_hz"] = i2c_hz
        ajuste = None
        if s == "bmi270" and len(f) > 2:
            # La FIFO entrega muestras contiguas al ritmo del reloj del chip: el tiempo de cada una
            # sale de una recta t = a + b·seq ajustada a las marcas de la placa (que tienen el
            # jitter de leer por lotes). Lo crudo queda en crudo/_flujos.
            n = len(f)
            sx = sum(r[1] for r in f); sy = sum(float(r[0]) for r in f)
            sxx = sum(r[1] * r[1] for r in f); sxy = sum(r[1] * float(r[0]) for r in f)
            b_ = (n * sxy - sx * sy) / (n * sxx - sx * sx)
            a_ = (sy - b_ * sx) / n
            res = [float(r[0]) - (a_ + b_ * r[1]) for r in f]
            for r in f:
                r[0] = f"{a_ + b_ * r[1]:.6f}"
            ajuste = {"periodo_s": round(b_, 9), "residuo_sd_ms": round((sum(x * x for x in res) / n) ** 0.5 * 1e3, 4),
                      "residuo_max_ms": round(max(abs(x) for x in res) * 1e3, 4)}
        dur = float(f[-1][0]) - float(f[0][0]) if len(f) > 1 else 0.0
        medida = (len(f) - 1) / dur if dur > 0 else None
        carpeta = os.path.join(base, s, escenario, sesion)
        os.makedirs(carpeta, exist_ok=True)
        with open(os.path.join(carpeta, "data.csv"), "w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh, lineterminator="\n")
            w.writerow(list(COLUMNAS[s]))
            w.writerows(f)
        meta = {
            "formato": 1,
            "sensor": s,
            "escenario": escenario,
            "chip": chip,
            "placa": placa,
            "fecha": fecha.isoformat(timespec="seconds"),
            "duracion_s": round(dur, 3),
            "frecuencia_hz": nominal,
            "frecuencia_medida_hz": round(medida, 4) if medida else None,
            "muestras": len(f),
            "config": config,
            "condiciones": condiciones,
            "autores": [a.strip() for a in autores.split(",")],
            "licencia": licencia,
            "columnas": COLUMNAS[s],
            "huecos": huecos(s, f, 1 / nominal if nominal else None),
            "eventos": eventos,
            "firmware": VERSION_FIRMWARE,
            "ajuste_tiempo": ajuste,
            "estado_final": {"fifo_max_bytes": ultimo[1], "fifo_desbordes": ultimo[2], "errores_i2c": ultimo[3]},
            "notas_tiempo": ("t_s es el reloj de la placa (esp_timer) desde START. BMI270: la placa fecha cada "
                             "lectura de la FIFO; t_s es la recta t = a + b·seq ajustada a esas marcas "
                             "(ver ajuste_tiempo). BMM350: momento de la lectura. BME688: momento del disparo "
                             "de la medición forzada."),
        }
        if origen:
            meta["origen_captura"] = origen
        if descripcion:
            meta["descripcion"] = descripcion
        with open(os.path.join(carpeta, "meta.json"), "w", encoding="utf-8") as fh:
            json.dump(meta, fh, ensure_ascii=False, indent=2)
        print(f"{s}: {len(f)} muestras, {dur:.1f} s, {medida or 0:.3f} Hz medidos, "
              f"huecos={len(meta['huecos'])} → {carpeta}", flush=True)
    return ultimo


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--placa", required=True, help="id de un perfil en placas/")
    ap.add_argument("--puerto", required=True)
    ap.add_argument("--sensores", help="lista separada por comas (por omisión, los del perfil)")
    ap.add_argument("--escenario", required=True)
    ap.add_argument("--sesion", required=True)
    ap.add_argument("--duracion", type=float, required=True, help="segundos")
    ap.add_argument("--cfg", action="append", default=[], help='p. ej. "bmi270 odr=100 acc=8"')
    ap.add_argument("--i2c-hz", type=int, help="por omisión, la del perfil")
    ap.add_argument("--condiciones", default="")
    ap.add_argument("--descripcion", default="", help="para escenarios nuevos")
    ap.add_argument("--eventos-programados", default="", help="segundos desde START, separados por comas")
    ap.add_argument("--etiqueta-eventos", default="evento")
    ap.add_argument("--inicio-en", default="", help="HH:MM:SS (hora local): espera hasta entonces")
    ap.add_argument("--chip", required=True, help="nombre neutro del chip físico: chip-a, chip-b… (uno nuevo por placa)")
    ap.add_argument("--autores", default="Luciano Radrigan")
    ap.add_argument("--licencia", default="pendiente")
    ap.add_argument("--base", help="por omisión, crudo/<placa>")
    args = ap.parse_args()

    try:
        prf = perfil.cargar(args.placa)
    except perfil.PerfilInvalido as e:
        sys.exit(str(e))
    args.base = args.base or os.path.join("crudo", prf["id"])
    args.i2c_hz = args.i2c_hz or prf["i2c"]["hz"]
    sensores = [s.strip() for s in (args.sensores or ",".join(prf["sensores"])).split(",") if s.strip()]
    for s in sensores:
        if s not in SENSORES:
            sys.exit(f"sensor desconocido: {s}")
    if not re.fullmatch(r"chip-[a-z]+", args.chip):
        sys.exit("el chip va como chip-a, chip-b…: nada de números de serie")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", args.escenario):
        sys.exit("el escenario va en minúsculas con guiones")

    placa = Placa(args.puerto, perfil.baudios(prf))
    placa.comando("STOP")
    placa.comando(f"CFG i2c hz={args.i2c_hz}")
    for s in SENSORES:
        placa.comando(f"CFG {s} on={1 if s in sensores else 0}")
    info = []
    for c in args.cfg:
        info = placa.comando(f"CFG {c}")
    info = placa.comando("INFO")
    cfg = leer_info(info)
    # "# info version=<v> placa=<id> ..." queda en cfg con la clave "version=<v>".
    version = next((v for k, v in cfg.items() if k.startswith("version=")), {})
    if f"version={VERSION_FIRMWARE}" not in " ".join(info):
        sys.exit(f"firmware inesperado: {info[:1]} (compílalo con herramientas/compilar.py --firmware captura)")
    if version.get("placa") != prf["id"]:
        sys.exit(f"el firmware de la placa se compiló para {version.get('placa')!r}, no para {prf['id']!r}")

    if args.inicio_en:
        h, m, s = (int(x) for x in args.inicio_en.split(":"))
        ahora = datetime.datetime.now()
        objetivo = ahora.replace(hour=h, minute=m, second=s, microsecond=0)
        if objetivo > ahora:
            time.sleep((objetivo - ahora).total_seconds())

    flujo_dir = os.path.join(args.base, "_flujos")
    os.makedirs(flujo_dir, exist_ok=True)
    flujo = open(os.path.join(flujo_dir, f"{args.escenario}-{args.sesion}.txt"), "w", encoding="utf-8")
    fecha = datetime.datetime.now().astimezone()
    resp = placa.comando("START")
    if not resp[-1].startswith("OK"):
        sys.exit(f"START falló: {resp}")
    t_host0 = time.monotonic()
    print(f"START {fecha.strftime('%H:%M:%S')} (hora local); dura {args.duracion:.0f} s", flush=True)

    filas = {s: [] for s in sensores}
    estados = []
    otras = []
    proximo_aviso = 60
    while time.monotonic() - t_host0 < args.duracion:
        l = placa.linea()
        if not l:
            continue
        flujo.write(l + "\n")
        tipo = l[:2]
        if tipo[:1] in PREFIJO and tipo[1:] == ",":
            sensor = PREFIJO[tipo[0]]
            if sensor in filas:
                filas[sensor].append(convertir(sensor, l[2:].split(","), cfg.get(sensor, {})))
        elif tipo == "S,":
            estados.append([int(x) for x in l[2:].split(",")])
        else:
            otras.append(l)
        transcurrido = time.monotonic() - t_host0
        if transcurrido >= proximo_aviso:
            print(f"  {transcurrido:.0f} s: " + ", ".join(f"{s}={len(f)}" for s, f in filas.items()), flush=True)
            proximo_aviso += 60
    resp = placa.comando("STOP")
    for l in resp:
        flujo.write(l + "\n")
        if l.startswith("I,") or l.startswith("M,") or l.startswith("E,"):
            sensor = PREFIJO[l[0]]
            if sensor in filas:
                filas[sensor].append(convertir(sensor, l[2:].split(","), cfg.get(sensor, {})))
        elif l.startswith("S,"):
            estados.append([int(x) for x in l[2:].split(",")])
    flujo.close()

    eventos = []
    for x in filter(None, args.eventos_programados.split(",")):
        eventos.append({"t_s": float(x), "etiqueta": args.etiqueta_eventos, "origen": "programado"})

    ultimo = escribir(args.base, prf["id"], sensores, cfg, filas, estados, eventos, fecha,
                      escenario=args.escenario, sesion=args.sesion, chip=args.chip, i2c_hz=args.i2c_hz,
                      condiciones=args.condiciones, autores=args.autores, licencia=args.licencia,
                      descripcion=args.descripcion)
    print(f"estado final: fifo_max={ultimo[1]} B, desbordes={ultimo[2]}, errores_i2c={ultimo[3]}")
    for l in otras:
        if not l.startswith(("OK", "# info")):
            print("aviso:", l)


if __name__ == "__main__":
    main()
