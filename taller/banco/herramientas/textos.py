"""Nombres y descripciones de los modelos, en los dos idiomas, a partir de la captura y del perfil.

Nada de lo que dicen depende de una placa en particular: la placa, el chip, la configuración y
la duración salen del meta.json de la captura; lo raro de una placa, de las notas_modelos de su
perfil (placas/<id>/placa.json). Las herramientas de ajuste aceptan además textos dados a mano.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perfil  # noqa: E402

SENSOR = {"bmi270": "BMI270", "bmm350": "BMM350", "bme688": "BME688"}
ESCENARIO = {"quieto": ("quieto", "at rest"), "reposo": ("en reposo", "at rest")}


def _chip(chip):
    """chip-a → chip A (los nombres neutros del contrato)."""
    return "chip " + chip.split("-", 1)[1].upper() if chip.startswith("chip-") else chip


def _num(x):
    return f"{x:g}".replace(".", ",") if isinstance(x, float) else str(x)


def configuracion(sensor, cfg):
    c = cfg or {}
    if sensor == "bmi270":
        return (f"{_num(c.get('odr_hz'))} Hz, ±{c.get('acc_rango_g')} g, ±{c.get('gyr_rango_dps')} dps",
                f"{c.get('odr_hz')} Hz, ±{c.get('acc_rango_g')} g, ±{c.get('gyr_rango_dps')} dps")
    if sensor == "bmm350":
        return (f"{_num(c.get('odr_hz'))} Hz, promedio de {c.get('promedio')}",
                f"{c.get('odr_hz'):g} Hz, average of {c.get('promedio')}")
    if sensor == "bme688":
        p = c.get("periodo_ms", 1000) / 1000
        return (f"una medición forzada cada {_num(p)} s, calefactor a {c.get('calefactor_c')} °C por {c.get('calefactor_ms')} ms",
                f"one forced measurement every {p:g} s, heater at {c.get('calefactor_c')} °C for {c.get('calefactor_ms')} ms")
    return ("", "")


def _duracion(s):
    if s >= 90:
        m = round(s / 60)
        return f"{m} minutos" if m != 1 else "1 minuto", f"{m} minutes" if m != 1 else "1 minute"
    return f"{round(s)} s", f"{round(s)} s"


def _nota(placa, sensor):
    try:
        n = perfil.cargar(placa).get("notas_modelos", {}).get(sensor)
    except (perfil.PerfilInvalido, OSError, ValueError):
        n = None
    return (" " + n["es"], " " + n["en"]) if n else ("", "")


def textos(tipo, sensor, escenario, meta, duracion_s=None):
    """{"nombre": {"es", "en"}, "descripcion": {"es", "en"}} de un modelo ruido-deriva o reproduccion."""
    S = SENSOR.get(sensor, sensor.upper())
    esc_es, esc_en = ESCENARIO.get(escenario, (escenario.replace("-", " "),) * 2)
    placa = meta["placa"]
    origen = f"{perfil.nombre_placa(placa)}, {_chip(meta['chip'])}"
    cfg_es, cfg_en = configuracion(sensor, meta.get("config"))
    dur_es, dur_en = _duracion(duracion_s if duracion_s is not None else meta["duracion_s"])
    nota_es, nota_en = _nota(placa, sensor)
    if tipo == "ruido-deriva":
        if sensor == "bmi270":
            sesgo_es = " Trae el sesgo del giro; el del acelerómetro queda en 0: sin una referencia no se separa de la inclinación de la mesa."
            sesgo_en = " It brings the gyro bias; the accelerometer bias is left at 0: without a reference it cannot be told apart from the table's tilt."
        else:
            sesgo_es = " El sesgo queda en 0: una captura sola no sabe el valor verdadero."
            sesgo_en = " The bias is left at 0: a capture alone does not know the true value."
        if sensor == "bme688":
            sesgo_es += " La deriva incluye los cambios lentos del ambiente."
            sesgo_en += " The drift includes the room's slow changes."
        return {
            "nombre": {"es": f"{S} {esc_es} ({origen})", "en": f"{S} {esc_en} ({origen})"},
            "descripcion": {
                "es": f"El valor que fijas, más el ruido y la deriva que midió un {S} real {esc_es} durante {dur_es} ({cfg_es}).{sesgo_es}{nota_es}",
                "en": f"The value you set, plus the noise and drift a real {S} showed {esc_en} for {dur_en} ({cfg_en}).{sesgo_en}{nota_en}",
            },
        }
    cal_es = " y la calibración del chip" if sensor in ("bmm350", "bme688") else ""
    cal_en = " and the chip's calibration" if sensor in ("bmm350", "bme688") else ""
    return {
        "nombre": {"es": f"{S} {esc_es}, captura real ({origen})", "en": f"{S} {esc_en}, real capture ({origen})"},
        "descripcion": {
            "es": f"{dur_es[0].upper() + dur_es[1:]} de un {S} real {esc_es} ({cfg_es}), en bucle, con los registros crudos de cada muestra{cal_es}: tu driver lee lo que leyó la placa.{nota_es}",
            "en": f"{dur_en[0].upper() + dur_en[1:]} of a real {S} {esc_en} ({cfg_en}), looped, with each sample's raw registers{cal_en}: your driver reads what the board read.{nota_en}",
        },
    }
