"""Perfiles de placa del banco: placas/<id>/placa.json.

Todo lo que cambia de una placa a otra vive en su perfil, no en el código: el MCU, la consola,
los pines del bus I²C y del SPI, los GPIO que nunca se tocan, la configuración de ESP-IDF
(flash, PSRAM) y los extras opcionales (un expansor de GPIO, una microSD, otros chips en el SPI).
El firmware se compila para una placa con herramientas/compilar.py, que genera de su perfil
placa_gen.h y sdkconfig.placa; las herramientas de captura y ajuste lo leen con cargar().

Formato (ver placas/_plantilla/placa.json, que es un ejemplo comentado):
{
  "id": "mi-placa",                      minúsculas, dígitos y guiones; va en meta.json y en los modelos
  "nombre": "Mi placa",                  como se muestra en los nombres de los modelos
  "objetivo": "esp32s3",                 IDF_TARGET
  "consola": {"tipo": "usb-serial-jtag"} o {"tipo": "uart", "uart": 0, "baudios": 921600},
  "i2c": {"sda": 8, "scl": 9, "hz": 400000, "pullups_internos": false},
  "gpio_reservados": [...],              flash, PSRAM, USB, arranque: el diagnóstico nunca los mueve
  "sdkconfig": ["CONFIG_ESPTOOLPY_FLASHSIZE_8MB=y", ...],
  "sensores": ["bmi270", "bme688"],      los que la placa tiene (la captura igual los detecta)
  "expansor": {"tipo": "fxl6408", "direccion": "0x44", "salidas_altas": [0],          opcional
               "salidas": {"rele": 1}},   nombre → salida, para el comando exp del diagnóstico
  "spi": {"host": "SPI2_HOST", "mosi": 11, "sclk": 12, "miso": 13,                         opcional
          "dispositivos": [{"nombre": "sd", "tipo": "microsd", "cs": "gpio:10", "khz": 4000}]},
  "notas_modelos": {"bmm350": {"es": "...", "en": "..."}}                                   opcional
}
Un CS es "gpio:<n>" (un pin del MCU) o "exp:<n>" (una salida del expansor).
"""

import json
import os
import re

RAIZ = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DIR_PLACAS = os.path.join(RAIZ, "placas")

# GPIO más alto de cada MCU (los perfiles no pueden nombrar uno mayor).
GPIO_MAX = {"esp32": 39, "esp32s2": 46, "esp32s3": 48, "esp32c3": 21, "esp32c6": 30, "esp32h2": 27}
# El pin del botón de arranque (BOOT): solo se lee como entrada.
GPIO_BOOT = {"esp32": 0, "esp32s2": 0, "esp32s3": 0, "esp32c3": 9, "esp32c6": 9, "esp32h2": 9}
CON_USB_SERIAL_JTAG = {"esp32s3", "esp32c3", "esp32c6", "esp32h2"}
SPI_HOSTS = {"SPI2_HOST", "SPI3_HOST"}
TIPOS_SPI = {"microsd", "sx1276", "max6675", "otro"}
EXPANSORES = {"fxl6408"}
SENSORES = {"bmi270", "bmm350", "bme688"}
ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
CS = re.compile(r"^(gpio|exp):(\d+)$")
EXP_BASE = 1000   # en C, un CS >= 1000 es la salida (cs - 1000) del expansor


class PerfilInvalido(ValueError):
    pass


def ruta(id_placa):
    return os.path.join(DIR_PLACAS, id_placa, "placa.json")


def disponibles():
    if not os.path.isdir(DIR_PLACAS):
        return []
    return sorted(d for d in os.listdir(DIR_PLACAS) if not d.startswith("_") and os.path.isfile(ruta(d)))


def cargar(id_placa):
    """El perfil de una placa, revisado. Lanza PerfilInvalido con todos los problemas juntos."""
    if not ID.match(id_placa or ""):
        raise PerfilInvalido(f"id de placa inválido: {id_placa!r}")
    if not os.path.isfile(ruta(id_placa)):
        raise PerfilInvalido(f"no hay perfil {ruta(id_placa)}; placas con perfil: {', '.join(disponibles()) or 'ninguna'}")
    with open(ruta(id_placa), encoding="utf-8") as fh:
        p = json.load(fh)
    problemas = revisar(p)
    if p.get("id") != id_placa:
        problemas.append(f"el id del perfil ({p.get('id')!r}) no es el nombre de su carpeta ({id_placa!r})")
    if problemas:
        raise PerfilInvalido(f"{ruta(id_placa)}:\n- " + "\n- ".join(problemas))
    return p


def revisar(p):
    errores = []

    def pin(nombre, v):
        tope = GPIO_MAX.get(p.get("objetivo"), 48)
        if not isinstance(v, int) or not 0 <= v <= tope:
            errores.append(f"{nombre}: {v!r} no es un GPIO de {p.get('objetivo')} (0–{tope})")

    for c in ("id", "nombre", "objetivo", "consola", "i2c", "gpio_reservados", "sdkconfig", "sensores"):
        if c not in p:
            errores.append(f"falta «{c}»")
    if errores:
        return errores
    if not ID.match(p["id"]):
        errores.append("id: solo minúsculas, dígitos y guiones")
    if p["objetivo"] not in GPIO_MAX:
        errores.append(f"objetivo {p['objetivo']!r} desconocido ({', '.join(sorted(GPIO_MAX))})")
    con = p["consola"]
    if con.get("tipo") == "usb-serial-jtag":
        if p["objetivo"] not in CON_USB_SERIAL_JTAG:
            errores.append(f"{p['objetivo']} no tiene USB-Serial/JTAG: usa una consola uart")
    elif con.get("tipo") == "uart":
        if con.get("uart", 0) not in (0, 1, 2):
            errores.append("consola.uart: 0, 1 o 2")
        if not isinstance(con.get("baudios"), int) or con["baudios"] < 115200:
            errores.append("consola.baudios: un entero ≥ 115200 (la IMU a 400 Hz necesita ≥ 460800)")
    else:
        errores.append("consola.tipo: usb-serial-jtag o uart")
    i2c = p["i2c"]
    pin("i2c.sda", i2c.get("sda"))
    pin("i2c.scl", i2c.get("scl"))
    if i2c.get("hz") not in (100000, 400000, 1000000):
        errores.append("i2c.hz: 100000, 400000 o 1000000")
    for g in p["gpio_reservados"]:
        pin("gpio_reservados", g)
    for linea in p["sdkconfig"]:
        if not re.match(r"^CONFIG_[A-Z0-9_]+=.+$", linea):
            errores.append(f"sdkconfig: {linea!r} no es CONFIG_X=valor")
        if linea.startswith(("CONFIG_IDF_TARGET", "CONFIG_ESP_CONSOLE_")):
            errores.append(f"sdkconfig: {linea.split('=')[0]} sale de «objetivo» y «consola», no se pone a mano")
    for s in p["sensores"]:
        if s not in SENSORES:
            errores.append(f"sensores: {s!r} no lo lee el firmware de captura ({', '.join(sorted(SENSORES))})")
    exp = p.get("expansor")
    if exp is not None:
        if exp.get("tipo") not in EXPANSORES:
            errores.append(f"expansor.tipo: {', '.join(sorted(EXPANSORES))}")
        if not re.match(r"^0x[0-7][0-9A-Fa-f]$", str(exp.get("direccion", ""))):
            errores.append("expansor.direccion: 0x08–0x77, como texto")
        for s in exp.get("salidas_altas", []):
            if not isinstance(s, int) or not 0 <= s <= 7:
                errores.append("expansor.salidas_altas: salidas 0–7")
        for nombre, s in (exp.get("salidas") or {}).items():
            if not re.match(r"^[a-z][a-z0-9_]{0,15}$", nombre) or not isinstance(s, int) or not 0 <= s <= 7:
                errores.append("expansor.salidas: nombre en minúsculas → salida 0–7")
    spi = p.get("spi")
    if spi is not None:
        if spi.get("host") not in SPI_HOSTS:
            errores.append(f"spi.host: {', '.join(sorted(SPI_HOSTS))}")
        for k in ("mosi", "sclk", "miso"):
            pin(f"spi.{k}", spi.get(k))
        nombres = set()
        for d in spi.get("dispositivos", []):
            n = d.get("nombre", "")
            if not re.match(r"^[a-z][a-z0-9_]*$", n) or n in nombres:
                errores.append(f"spi.dispositivos: nombre {n!r} inválido o repetido")
            nombres.add(n)
            if d.get("tipo") not in TIPOS_SPI:
                errores.append(f"spi.dispositivos[{n}].tipo: {', '.join(sorted(TIPOS_SPI))}")
            m = CS.match(str(d.get("cs", "")))
            if not m:
                errores.append(f"spi.dispositivos[{n}].cs: «gpio:<n>» o «exp:<n>»")
            elif m.group(1) == "exp" and exp is None:
                errores.append(f"spi.dispositivos[{n}].cs usa el expansor, y la placa no declara uno")
            elif m.group(1) == "gpio":
                pin(f"spi.dispositivos[{n}].cs", int(m.group(2)))
        for t in ("microsd", "sx1276", "max6675"):
            if sum(1 for d in spi.get("dispositivos", []) if d.get("tipo") == t) > 1:
                errores.append(f"spi.dispositivos: más de un {t} (el diagnóstico prueba uno)")
    usados = [i2c.get("sda"), i2c.get("scl")] + ([spi.get(k) for k in ("mosi", "sclk", "miso")] if spi else [])
    if len(set(usados)) != len(usados):
        errores.append("dos buses usan el mismo GPIO")
    return errores


def nombre_placa(id_placa):
    """El nombre para mostrar; el id si la placa no tiene perfil (capturas de otro banco)."""
    try:
        return cargar(id_placa)["nombre"]
    except (PerfilInvalido, OSError, json.JSONDecodeError):
        return id_placa


def baudios(p):
    return p["consola"]["baudios"] if p["consola"]["tipo"] == "uart" else 115200


def _cs_c(cs):
    tipo, n = CS.match(cs).groups()
    return EXP_BASE + int(n) if tipo == "exp" else int(n)


def header_c(p):
    """placa_gen.h: los pines y extras de la placa como macros para el firmware."""
    L = [f"/* Generado por herramientas/compilar.py desde placas/{p['id']}/placa.json. No editar. */",
         "#ifndef PLACA_GEN_H", "#define PLACA_GEN_H", "",
         f'#define PLACA_ID "{p["id"]}"',
         f"#define PLACA_GPIO_MAX {GPIO_MAX[p['objetivo']]}",
         f"#define PLACA_GPIO_BOOT {GPIO_BOOT[p['objetivo']]}"]
    con = p["consola"]
    if con["tipo"] == "usb-serial-jtag":
        L.append("#define PLACA_CONSOLA_USB_SERIAL_JTAG 1")
    else:
        L += ["#define PLACA_CONSOLA_USB_SERIAL_JTAG 0",
              f"#define PLACA_CONSOLA_UART {con.get('uart', 0)}",
              f"#define PLACA_CONSOLA_BAUDIOS {con['baudios']}"]
    i2c = p["i2c"]
    L += [f"#define PLACA_I2C_SDA {i2c['sda']}", f"#define PLACA_I2C_SCL {i2c['scl']}",
          f"#define PLACA_I2C_HZ {i2c['hz']}",
          f"#define PLACA_I2C_PULLUPS_INTERNOS {'true' if i2c.get('pullups_internos') else 'false'}"]
    res = sorted(set(p["gpio_reservados"]))
    L += [f"#define PLACA_GPIO_RESERVADOS {{ {', '.join(map(str, res)) if res else '-1'} }}"]
    exp = p.get("expansor")
    if exp:
        L += [f"#define PLACA_EXP_FXL6408 {exp['direccion']}",
              f"#define PLACA_EXP_SALIDAS_ALTAS {{ {', '.join(map(str, exp.get('salidas_altas', []))) or '-1'} }}"]
        nombradas = exp.get("salidas") or {}
        L += ["#define PLACA_EXP_NOMBRES { " + (", ".join(f'"{n}"' for n in nombradas) or '""') + " }",
              "#define PLACA_EXP_PINES { " + (", ".join(str(v) for v in nombradas.values()) or "-1") + " }",
              f"#define PLACA_EXP_N_NOMBRADAS {len(nombradas)}"]
    spi = p.get("spi")
    if spi:
        L += [f"#define PLACA_SPI_HOST {spi['host']}", f"#define PLACA_SPI_MOSI {spi['mosi']}",
              f"#define PLACA_SPI_SCLK {spi['sclk']}", f"#define PLACA_SPI_MISO {spi['miso']}",
              f"#define PLACA_EXP_BASE {EXP_BASE}"]
        ds = spi.get("dispositivos", [])
        if ds:
            L += ["#define PLACA_SPI_CS_TODOS { " + ", ".join(str(_cs_c(d["cs"])) for d in ds) + " }",
                  "#define PLACA_SPI_CS_NOMBRES { " + ", ".join(f'"{d["nombre"]}"' for d in ds) + " }",
                  f"#define PLACA_SPI_N {len(ds)}"]
        macro = {"microsd": "SD", "sx1276": "LORA", "max6675": "TERMO"}
        for d in ds:
            if d["tipo"] in macro:
                L.append(f"#define PLACA_{macro[d['tipo']]}_CS {_cs_c(d['cs'])}")
                if d["tipo"] == "microsd":
                    L.append(f"#define PLACA_SD_KHZ {int(d.get('khz', 4000))}")
    L += ["", "#endif", ""]
    return "\n".join(L)


def sdkconfig(p):
    """sdkconfig.placa: el objetivo, la consola y lo propio de la placa (flash, PSRAM…)."""
    L = [f"# Generado desde placas/{p['id']}/placa.json", f'CONFIG_IDF_TARGET="{p["objetivo"]}"']
    if p["consola"]["tipo"] == "usb-serial-jtag":
        L.append("CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG=y")
    else:
        L += ["CONFIG_ESP_CONSOLE_UART_CUSTOM=y" if p["consola"].get("uart", 0) else "CONFIG_ESP_CONSOLE_UART_DEFAULT=y",
              f"CONFIG_ESP_CONSOLE_UART_NUM={p['consola'].get('uart', 0)}"]
    return "\n".join(L + list(p["sdkconfig"])) + "\n"


if __name__ == "__main__":
    import sys
    ids = sys.argv[1:] or disponibles()
    malos = 0
    for i in ids:
        try:
            cargar(i)
            print(f"ok {i}")
        except PerfilInvalido as e:
            malos += 1
            print(f"ERROR {e}")
    sys.exit(1 if malos else 0)
