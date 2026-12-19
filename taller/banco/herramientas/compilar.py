"""Compila (y si se pide, flashea) un firmware del banco para una placa con perfil.

    python3 -I herramientas/compilar.py --firmware captura --placa <id>
    python3 -I herramientas/compilar.py --firmware diagnostico --placa <id> --flashear --puerto <puerto>
    python3 -I herramientas/compilar.py --firmware labs --placa <id> --lab SEN-02 [--sin-esperas] [--firmlab <ruta>]

labs (sesión con la placa, H.1/H.2): un lab de sensores de FirmLab tal cual, con el registro I²C
(firmware/comun/registro_i2c). Del ejemplo del bloque (el código del lab) solo cambian los pines:
board_pins.h se genera del perfil a partir del de FirmLab. --sin-esperas compila el driver sin sus
esperas con las mismas recetas que tools/wasm/build-drivers.sh de FirmLab (BME688 y BMI270).

Corre en el computador (no en un contenedor): genera desde placas/<id>/placa.json, en
firmware/<firmware>/build-<id>/placa/, el encabezado placa_gen.h y sdkconfig.placa, y llama a
ESP-IDF dentro de su contenedor (espressif/idf:v5.5.5). Cada placa compila en su propia carpeta
build-<id>, así que se pueden tener varias a la vez.

Flashear: solo con --puerto dado a mano (un puerto confirmado con el dueño; nunca se adivina).
Nunca borra la flash entera (no hay erase_flash): escribe el bootloader, la tabla de particiones
y la app, como `idf.py flash`.
"""

import argparse
import os
import re
import shutil
import stat
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perfil  # noqa: E402

IMAGEN_IDF = "espressif/idf:v5.5.5@sha256:a9231d0697ab8f7517cc072e93b7c83e04907bfbfba80b6440d7dbbf90665cf2"
FIRMWARES = ("captura", "diagnostico", "labs")
# Los labs de sensores de la ESP32 en FirmLab y su bloque (apps/web/src/domain/emulator/wasm-labs.ts).
LABS = {"SEN-01": "firmlab-i2c", "SEN-02": "bme688", "SEN-03": "bmi270", "SEN-04": "bmm350", "SEN-05": "fxl6408"}


def sin_esperas(bloque, texto):
    """Las recetas de tools/wasm/build-drivers.sh de FirmLab (Etapa 18.4), las mismas líneas."""
    if bloque == "bme688":
        out = re.sub(r"^        bus->delay_ms\(bus->ctx, 10\);\n", "", texto, flags=re.M)
        out = out.replace("    } while (!(status & NEW_DATA) && waited < 500);", "    } while (0);")
        out = re.sub(r"^    if \(!\(status & NEW_DATA\)\) return SENSOR_ERR_TIMEOUT;\n", "", out, flags=re.M)
        if "    } while (0);" not in out or "SENSOR_ERR_TIMEOUT;" in out:
            sys.exit("la receta sin esperas del BME688 ya no calza con el driver de FirmLab")
        return out
    if bloque == "bmi270":
        out = re.sub(r"^    bus->delay_ms\(bus->ctx, (2|20)\);\n", "", texto, flags=re.M)
        out = re.sub(r"^    bus->delay_ms\(bus->ctx, 1\);.*\n", "", out, flags=re.M)
        if "delay_ms" in out:
            sys.exit("la receta sin esperas del BMI270 ya no calza con el driver de FirmLab")
        return out
    sys.exit(f"FirmLab no tiene una versión sin esperas del bloque {bloque}")


def preparar_lab(args, raiz, gen):
    """Copia el lab y su board_pins.h con los pines de la placa; devuelve el bloque y su carpeta."""
    p = perfil.cargar(args.placa)
    bloque = LABS[args.lab]
    origen = os.path.join(args.firmlab, "packs", "blocks", bloque)
    lab = os.path.join(raiz, gen, "lab")
    os.makedirs(lab, exist_ok=True)
    escribir_si_cambia(os.path.join(lab, "main.c"), open(os.path.join(origen, "example", "main.c"), encoding="utf-8").read())
    pines = open(os.path.join(origen, "example", "board_pins.h"), encoding="utf-8").read()
    nuevos = re.sub(r"(#define BOARD_I2C_SDA\s+)\d+", rf"\g<1>{p['i2c']['sda']}", pines)
    nuevos = re.sub(r"(#define BOARD_I2C_SCL\s+)\d+", rf"\g<1>{p['i2c']['scl']}", nuevos)
    nuevos = nuevos.replace("#define BOARD_PINS_H", f"#define BOARD_PINS_H\n/* [banco] pines de placas/{p['id']}/placa.json; el resto, como en FirmLab. */", 1)
    escribir_si_cambia(os.path.join(lab, "board_pins.h"), nuevos)
    carpeta = f"/firmlab/packs/blocks/{bloque}"
    if args.sin_esperas:
        copia = os.path.join(raiz, gen, "bloque", bloque)
        if os.path.isdir(copia):
            shutil.rmtree(copia)
        shutil.copytree(origen, copia, ignore=shutil.ignore_patterns("example"))
        c = os.path.join(copia, f"{bloque}.c")
        escribir_si_cambia(c, sin_esperas(bloque, open(c, encoding="utf-8").read()))
        carpeta = f"/banco/{gen}/bloque/{bloque}"
    return bloque, carpeta


def escribir_si_cambia(ruta, texto):
    """Escribe y dice si el contenido cambió (para no recompilar todo sin motivo)."""
    viejo = open(ruta, encoding="utf-8").read() if os.path.isfile(ruta) else None
    if viejo != texto:
        with open(ruta, "w", encoding="utf-8") as fh:
            fh.write(texto)
    return viejo != texto


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--firmware", required=True, choices=FIRMWARES)
    ap.add_argument("--placa", required=True, help=f"perfil en placas/ ({', '.join(perfil.disponibles())})")
    ap.add_argument("--flashear", action="store_true")
    ap.add_argument("--puerto", help="obligatorio con --flashear")
    ap.add_argument("--lab", choices=sorted(LABS), help="con --firmware labs")
    ap.add_argument("--sin-esperas", action="store_true", help="con --firmware labs: el driver sin sus esperas")
    ap.add_argument("--firmlab", default="/tmp/firmlab-main", help="un checkout de FirmLab (solo lectura)")
    ap.add_argument("--registro", action="store_true",
                    help="con --firmware diagnostico: enlaza firmware/comun/registro_i2c (cada transacción I²C por la consola)")
    ap.add_argument("--tick", type=int, choices=(100, 1000), help="con --firmware labs: CONFIG_FREERTOS_HZ (por omisión 100)")
    args = ap.parse_args()
    if args.registro and args.firmware != "diagnostico":
        sys.exit("--registro va con --firmware diagnostico (labs ya lo lleva siempre)")
    if (args.firmware == "labs") != (args.lab is not None):
        sys.exit("--lab va con --firmware labs, y --firmware labs necesita --lab")

    try:
        p = perfil.cargar(args.placa)
    except perfil.PerfilInvalido as e:
        sys.exit(str(e))
    if args.flashear:
        if not args.puerto:
            sys.exit("--flashear necesita --puerto: el puerto confirmado de la placa")
        if not os.path.exists(args.puerto) or not stat.S_ISCHR(os.stat(args.puerto).st_mode):
            sys.exit(f"{args.puerto} no es un puerto serie conectado")

    raiz = perfil.RAIZ
    fw = os.path.join("firmware", args.firmware)
    sufijo = f"-{args.lab}{'-sin-esperas' if args.sin_esperas else ''}{'-tick1000' if args.tick == 1000 else ''}" if args.lab else ""
    sufijo += "-registro" if args.registro else ""
    build = os.path.join(fw, f"build-{p['id']}{sufijo}")
    gen = os.path.join(build, "placa")
    os.makedirs(os.path.join(raiz, gen), exist_ok=True)
    escribir_si_cambia(os.path.join(raiz, gen, "placa_gen.h"), perfil.header_c(p))
    extra_sdk = f"CONFIG_FREERTOS_HZ={args.tick}\n" if args.lab and args.tick else ""
    if escribir_si_cambia(os.path.join(raiz, gen, "sdkconfig.placa"), perfil.sdkconfig(p) + extra_sdk):
        # Un sdkconfig existente manda sobre los defaults: si el perfil cambió, se rehace.
        viejo = os.path.join(raiz, build, "sdkconfig")
        if os.path.isfile(viejo):
            os.remove(viejo)

    b = "/banco"
    extra = []
    if args.lab:
        bloque, carpeta = preparar_lab(args, raiz, gen)
        extra = [f"-DBANCO_FIRMLAB=/firmlab", f"-DBANCO_BLOQUE={bloque}", f"-DBANCO_BLOQUE_DIR={carpeta}"]
    idf = ["idf.py", "-B", f"{b}/{build}", *extra,
           f"-DBANCO_PLACA_DIR={b}/{gen}",
           f"-DSDKCONFIG={b}/{build}/sdkconfig",
           f"-DSDKCONFIG_DEFAULTS={b}/{fw}/sdkconfig.defaults;{b}/{gen}/sdkconfig.placa",
           f"-DIDF_TARGET={p['objetivo']}"]
    docker = ["docker", "run", "--rm", "--name", f"banco-idf-{args.firmware}-{p['id']}",
              "-u", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp",
              "-v", f"{raiz}:{b}", "-w", f"{b}/{fw}"]
    if args.lab:
        docker[-2:-2] = ["-v", f"{os.path.abspath(args.firmlab)}:/firmlab:ro", "-e", f"BANCO_BLOQUE={LABS[args.lab]}"]
        docker[docker.index("--name") + 1] += f"-{args.lab.lower()}"
    if args.registro:
        docker[-2:-2] = ["-e", "BANCO_REGISTRO=1"]
        docker[docker.index("--name") + 1] += "-registro"
    if args.flashear:
        docker += ["--device", args.puerto, "--group-add", "dialout"]
        idf += ["-p", args.puerto, "build", "flash"]
    else:
        idf += ["build"]
    print("+", " ".join(docker + [IMAGEN_IDF] + idf), flush=True)
    r = subprocess.run(docker + [IMAGEN_IDF] + idf)
    if r.returncode == 0:
        print(f"listo: {args.firmware} para {p['id']} en {build}" + (f", flasheado en {args.puerto}" if args.flashear else ""))
    sys.exit(r.returncode)


if __name__ == "__main__":
    main()
