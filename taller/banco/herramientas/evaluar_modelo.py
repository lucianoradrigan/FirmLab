"""Evaluador de referencia de los modelos de sensor (contrato §5.4), en Python.

Sigue al pie de la letra el motor de la plataforma (FirmLab, packages/sim-core/src/sensors/
model-engine.ts y stats.ts, rama main en cf5375d): el mismo generador (mulberry32 + Box–Muller,
usando los dos valores), la misma semilla por magnitud (semilla·7919 + i·104729), el mismo orden de
sorteos (en cada paso y en cada magnitud: primero el AR(1), después el paseo aleatorio) y las mismas
fórmulas de respuesta, tabla y reproducción. Así la Parte C puede comparar las dos implementaciones
con las mismas semillas; solo pueden diferir en el último bit de log/sin/cos.

    m = Modelo(json.load(...), csv_texto=None, semilla=1)
    m.set_base({"gyr_x": 0.0}); m.sample(t)  →  {"gyr_x": ...}
"""

import math

M32 = 0xFFFFFFFF


def mulberry32(semilla):
    a = semilla & M32

    def siguiente():
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return siguiente


def gaussiana(semilla):
    uniforme = mulberry32(semilla)
    reserva = [None]

    def siguiente():
        if reserva[0] is not None:
            s, reserva[0] = reserva[0], None
            return s
        u = max(uniforme(), 5e-324)
        v = uniforme()
        r = math.sqrt(-2 * math.log(u))
        reserva[0] = r * math.sin(2 * math.pi * v)
        return r * math.cos(2 * math.pi * v)

    return siguiente


EVENTOS = {"soplido": "soplar", "mano-encima": "calor", "ventilacion": "aire", "golpecito": "golpe",
           "agitar": "agitar", "vibracion": "vibrar", "iman-cerca": "iman", "cerca-notebook": "notebook"}


def por_magnitud(params):
    if not isinstance(params, dict):
        return {}, {}
    if isinstance(params.get("magnitudes"), dict):
        return params["magnitudes"], params
    per = {k: v for k, v in params.items() if isinstance(v, dict)}
    ajustes = {k: v for k, v in params.items() if not isinstance(v, dict)}
    return per, ajustes


def _escalon(f, t):
    if t <= 0:
        return 0.0
    if f["forma"] == "primer-orden":
        return 1 - math.exp(-t / f["tau_s"])
    wn = 1 / f["tau_s"]
    z = f.get("zeta", 0.7)
    if z < 1:
        wd = wn * math.sqrt(1 - z * z)
        return 1 - math.exp(-z * wn * t) * (math.cos(wd * t) + (z / math.sqrt(1 - z * z)) * math.sin(wd * t))
    if z == 1:
        return 1 - math.exp(-wn * t) * (1 + wn * t)
    r = math.sqrt(z * z - 1)
    s1, s2 = -wn * (z - r), -wn * (z + r)
    return 1 - (s2 * math.exp(s1 * t) - s1 * math.exp(s2 * t)) / (s2 - s1)


def respuesta_en(f, t):
    u = t - f.get("retardo_s", 0)
    if u < 0:
        return 0.0
    if f["forma"] == "impulso":
        z = f.get("zeta")
        if z is None or z >= 1:
            return f["ganancia"] * math.exp(-u / f["tau_s"])
        wn = 1 / f["tau_s"]
        return f["ganancia"] * math.exp(-z * wn * u) * math.sin(wn * math.sqrt(1 - z * z) * u)
    on = _escalon(f, u)
    off = 0.0 if f.get("duracion_s") is None else _escalon(f, u - f["duracion_s"])
    return f["ganancia"] * (on - off)


def interpolar(puntos, x, col, periodo):
    if not puntos:
        return 0.0
    x0, xn = puntos[0][0], puntos[-1][0]
    u = x
    if periodo and periodo > 0:
        u = ((x - x0) % periodo + periodo) % periodo + x0
    if u <= x0:
        return puntos[0][col]
    if u >= xn:
        return puntos[-1][col]
    for a, b in zip(puntos, puntos[1:]):
        if u <= b[0]:
            f = (u - a[0]) / (b[0] - a[0])
            return a[col] + f * (b[col] - a[col])
    return puntos[-1][col]


class Modelo:
    def __init__(self, modelo, csv_texto=None, semilla=1):
        self.m = modelo
        self.semilla = semilla
        per, ajustes = por_magnitud(modelo["parametros"])
        tasa = ajustes.get("frecuencia_hz")
        self.tasa = tasa if isinstance(tasa, (int, float)) and tasa > 0 else 100
        self.base = {}
        self.ambiente = 25.0
        self.entrada = 0.0
        if modelo["tipo"] == "reproduccion":
            self.rep = self._cargar(csv_texto or "")
        if modelo["tipo"] == "tabla":
            xs = [p[0] for p in modelo["parametros"]["puntos"]]
            self.entrada = modelo["parametros"].get("entrada", {}).get("min", min(xs))
        self.reset()

    def reset(self):
        self.pasos = 0
        self.ultimo = 0.0
        self.disparos = []
        self.ruido = [{"ar": 0.0, "paseo": 0.0, "g": gaussiana((self.semilla * 7919 + i * 104729) & M32)}
                      for i in range(len(self.m["magnitudes"]))]

    def set_base(self, valores):
        self.base.update(valores)

    def disparar(self):
        self.disparos.append(self.ultimo)

    def sample(self, t):
        if t < self.ultimo:
            d = [x for x in self.disparos if x <= t]
            self.reset()
            self.disparos = d
        self.ultimo = t
        tipo = self.m["tipo"]
        if tipo == "ruido-deriva":
            return self._ruido(t)
        if tipo == "respuesta":
            per, _ = por_magnitud(self.m["parametros"])
            return {mg["nombre"]: self.base.get(mg["nombre"], 0.0)
                    + (sum(respuesta_en(per[mg["nombre"]], t - a) for a in self.disparos) if mg["nombre"] in per else 0.0)
                    for mg in self.m["magnitudes"]}
        if tipo == "tabla":
            p = self.m["parametros"]
            periodo = None
            if p.get("entrada", {}).get("ciclica"):
                xs = [q[0] for q in p["puntos"]]
                e = p["entrada"]
                periodo = (e["max"] - e["min"]) if "min" in e and "max" in e else max(xs) - min(xs)
            return {mg["nombre"]: interpolar(p["puntos"], self.entrada, i + 1, periodo) for i, mg in enumerate(self.m["magnitudes"])}
        return self._reproducir(t)

    def _ruido(self, t):
        per, _ = por_magnitud(self.m["parametros"])
        dt = 1 / self.tasa
        objetivo = min(math.floor(t * self.tasa + 1e-9), self.pasos + 600 * self.tasa)
        while self.pasos < objetivo:
            for i, mg in enumerate(self.m["magnitudes"]):
                p = per.get(mg["nombre"])
                if not p:
                    continue
                s = self.ruido[i]
                s["ar"] = p["ar1_phi"] * s["ar"] + p["ruido_blanco_sd"] * math.sqrt(1 - p["ar1_phi"] ** 2) * s["g"]()
                s["paseo"] += p["paseo_aleatorio_sd"] * math.sqrt(dt) * s["g"]()
            self.pasos += 1
        out = {}
        for i, mg in enumerate(self.m["magnitudes"]):
            p = per.get(mg["nombre"])
            s = self.ruido[i]
            temp = p["coef_temperatura"] * (self.ambiente - p.get("temp_ref_c", 25)) if p and p.get("coef_temperatura") else 0.0
            out[mg["nombre"]] = self.base.get(mg["nombre"], 0.0) + ((p["sesgo"] + s["ar"] + s["paseo"] + temp) if p else 0.0)
        return out

    def _cargar(self, texto):
        lineas = [l for l in texto.lstrip("﻿").splitlines() if l.strip()]
        cols = [c.strip() for c in lineas[0].split(",")]
        datos = {c: [] for c in cols}
        for l in lineas[1:]:
            celdas = l.split(",")
            for i, c in enumerate(cols):
                datos[c].append(float(celdas[i]) if i < len(celdas) else float("nan"))
        valores = {}
        for mg in self.m["magnitudes"]:
            c = mg.get("columna") or (mg["nombre"] if mg["nombre"] in cols else
                                      next((x for x in cols if x.startswith(mg["nombre"] + "_") and x != mg.get("registro")), None))
            if c in datos:
                valores[mg["nombre"]] = datos[c]
        return {"t": datos["t_s"], "valores": valores, "bucle": self.m["parametros"].get("bucle") is not False}

    def _reproducir(self, t):
        r = self.rep
        ts = r["t"]
        t0, fin = ts[0], ts[-1]
        periodo = fin - t0 + ((fin - t0) / (len(ts) - 1) if len(ts) > 1 else 1)
        u = t0 + (t % periodo if r["bucle"] and periodo > 0 else t)
        lo, hi = 0, len(ts) - 1
        while lo < hi:
            mid = (lo + hi + 1) >> 1
            if ts[mid] <= u:
                lo = mid
            else:
                hi = mid - 1
        return {k: v[lo] for k, v in r["valores"].items()}


if __name__ == "__main__":
    # Autoprueba: los primeros sorteos de la semilla 1, para compararlos con stats.ts.
    g = gaussiana(1)
    print([round(g(), 12) for _ in range(4)])
