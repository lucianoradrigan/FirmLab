"""Revisa que entregas/ cumpla el contrato banco ↔ plataforma, v2 (B.7, Etapa 18.2: D1, D2 y D3).

Uso: python -I herramientas/validar_entrega.py [entregas]
Sale con código 1 si encuentra un error. Los avisos (cosas pendientes del dueño) no hacen fallar.
"""
import csv
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import contrato_v2  # noqa: E402

BASE = sys.argv[1] if len(sys.argv) > 1 else "entregas"
SENSORES = {"bme688", "bmi270", "bmm350"}
TIPOS = {"reproduccion", "ruido-deriva", "respuesta", "tabla"}
VEREDICTOS = {"bueno", "aceptable", "pobre"}
ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
MAC = re.compile(r"\b([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b")
IP = re.compile(r"\b(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}\b")
CORREO = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
LIMITE_SENSOR = 20 * 1024 * 1024
LIMITE_REPRO = 2 * 1024 * 1024

errores, avisos = [], []


def error(ruta, msg):
    errores.append(f"{ruta}: {msg}")


def json_de(ruta):
    try:
        return json.load(open(ruta, encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        error(ruta, f"JSON inválido ({e})")
        return None


def revisar_texto(ruta):
    """Sin MAC, IP ni correos en ningún archivo de texto de la entrega."""
    with open(ruta, encoding="utf-8", errors="replace") as fh:
        for n, linea in enumerate(fh, 1):
            for nombre, rx in (("MAC", MAC), ("IP", IP), ("correo", CORREO)):
                m = rx.search(linea)
                if m and not (nombre == "IP" and ruta.endswith(".csv")):
                    error(ruta, f"línea {n}: parece una {nombre}: {m.group(0)!r}")


def revisar_captura(ruta):
    meta = json_de(os.path.join(ruta, "meta.json"))
    if meta is None:
        return
    for c in ("formato", "sensor", "escenario", "chip", "placa", "fecha", "duracion_s", "frecuencia_hz",
              "config", "condiciones", "autores", "licencia", "columnas"):
        if c not in meta:
            error(ruta, f"meta.json sin «{c}»")
    if meta.get("licencia") in (None, "", "pendiente"):
        error(ruta, "sin licencia (D3: CC-BY-4.0)")
    elif not meta.get("atribucion"):
        avisos.append(f"{ruta}: sin atribución (D3)")
    if not re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$", str(meta.get("fecha", ""))):
        error(ruta, "fecha sin formato ISO 8601 con desfase")
    if not ID.match(str(meta.get("chip", ""))):
        error(ruta, "chip con nombre no neutro")
    datos = os.path.join(ruta, "data.csv")
    with open(datos, encoding="utf-8", newline="") as fh:
        lector = csv.reader(fh)
        cab = next(lector)
        if cab[0] != "t_s":
            error(datos, "la primera columna no es t_s")
        if list(meta.get("columnas", {})) != cab:
            error(datos, "las columnas no coinciden con meta.json")
        anterior = None
        for n, fila in enumerate(lector, 2):
            t = float(fila[0])
            if anterior is not None and t < anterior:
                error(datos, f"línea {n}: el tiempo retrocede")
                break
            anterior = t


def revisar_modelo(ruta, sensor):
    m = json_de(os.path.join(ruta, "model.json"))
    if m is None:
        return
    if m.get("id") != os.path.basename(ruta):
        error(ruta, "el id no es el nombre de la carpeta")
    if m.get("sensor") != sensor:
        error(ruta, "el sensor no es el de la carpeta")
    if m.get("tipo") not in TIPOS:
        error(ruta, f"tipo desconocido {m.get('tipo')!r}")
    for idioma in ("es", "en"):
        if not m.get("nombre", {}).get(idioma) or not m.get("descripcion", {}).get(idioma):
            error(ruta, f"nombre o descripción sin «{idioma}»")
    o = m.get("origen", {})
    for cap in o.get("capturas", []):
        meta = os.path.join(os.path.dirname(os.path.dirname(ruta)), cap, "meta.json")
        if os.path.isfile(meta):
            mc = json.load(open(meta, encoding="utf-8"))
            if (mc.get("placa"), mc.get("chip")) != (o.get("placa"), o.get("chip")):
                error(ruta, f"origen {o.get('placa')}/{o.get('chip')} distinto de la captura {cap}")
        else:
            avisos.append(f"{ruta}: la captura {cap} no está en la entrega")
    if any("@" in a for a in o.get("autores", [])):
        error(ruta, "un autor con correo")
    if o.get("licencia") in (None, "", "pendiente"):
        error(ruta, "sin licencia")
    if m.get("calibracion"):
        cal = os.path.join(os.path.dirname(os.path.dirname(ruta)), m["calibracion"])
        if not os.path.isfile(cal):
            error(ruta, f"falta la calibración {m['calibracion']}")
    if not o.get("atribucion"):
        avisos.append(f"{ruta}: sin atribución (D3)")
    if m.get("tipo") == "reproduccion":
        d = os.path.join(ruta, "data.csv")
        if not os.path.isfile(d):
            error(ruta, "reproducción sin data.csv")
        elif os.path.getsize(d) > LIMITE_REPRO:
            error(d, "pasa de 2 MB")
    met = json_de(os.path.join(ruta, "metricas.json"))
    if met:
        if met.get("veredicto") not in VEREDICTOS:
            error(ruta, "metricas.json sin veredicto válido")
        nombres = {x["nombre"] for x in m.get("magnitudes", [])}
        for k in met.get("por_magnitud", {}):
            if k not in nombres:
                error(ruta, f"metricas.json con una magnitud que el modelo no tiene: {k}")
        # D2: el veredicto sale de las métricas, igual para todos los modelos.
        # D2.1 (v2.1): en un escenario de reposo, con la tolerancia de la hoja de datos.
        escenario = (m.get("origen") or {}).get("escenario")
        por = met.get("por_magnitud", {})
        if por and all("sd_real" in x for x in por.values()):
            esperado = contrato_v2.peor([
                contrato_v2.veredicto_estadistico(x, sensor == "bmi270", contrato_v2.tolerancia_reposo(sensor, n, escenario))
                for n, x in por.items()])
            if met.get("veredicto") != esperado:
                error(ruta, f"veredicto {met.get('veredicto')!r}, pero D2.1 da {esperado!r}")
        elif por:
            avisos.append(f"{ruta}: metricas.json sin sd_real: no se puede aplicar D2 (herramientas/recalcular_veredicto.py)")
    if not os.path.isfile(os.path.join(ruta, "validacion.png")):
        error(ruta, "falta validacion.png")


def revisar_calibracion(ruta, sensor):
    """D1: crudo tal como se leyó y coeficientes que salen de ese crudo."""
    dato = json_de(ruta)
    if dato is None:
        return
    if dato.get("sensor") != sensor:
        error(ruta, "el sensor no es el de la carpeta")
    for p in contrato_v2.revisar_calibracion(dato):
        error(ruta, p)
    if dato.get("licencia") in (None, "", "pendiente"):
        error(ruta, "sin licencia (D3)")


def revisar_tiempos(ruta, sensor):
    """Formato 2: por paso, id, mediana, p10, p90, n, condiciones, nack y borra_al_leer."""
    dato = json_de(ruta)
    if dato is None:
        return
    if dato.get("formato") != 2:
        error(ruta, "los tiempos van en formato 2 (contrato v2)")
        return
    if dato.get("sensor") != sensor:
        error(ruta, "el sensor no es el de la carpeta")
    ids = set()
    for p in dato.get("pasos", []):
        for c in ("id", "que", "mediana_ms", "p10_ms", "p90_ms", "n", "condiciones", "nack", "borra_al_leer"):
            if c not in p:
                error(ruta, f"paso {p.get('id')} sin «{c}»")
        if p.get("id") in ids:
            error(ruta, f"paso {p.get('id')} repetido")
        ids.add(p.get("id"))
        if not p.get("p10_ms", 0) <= p.get("mediana_ms", 0) <= p.get("p90_ms", 0):
            error(ruta, f"paso {p.get('id')}: no se cumple p10 ≤ mediana ≤ p90")
        if "bus_hz" not in p.get("condiciones", {}):
            error(ruta, f"paso {p.get('id')}: condiciones sin bus_hz")
    if dato.get("licencia") in (None, "", "pendiente"):
        error(ruta, "sin licencia (D3)")


def main():
    for raiz, _, archivos in os.walk(BASE):
        for a in archivos:
            if a.endswith((".json", ".csv", ".md")):
                revisar_texto(os.path.join(raiz, a))
    sens = os.path.join(BASE, "sensores")
    for s in sorted(os.listdir(sens)) if os.path.isdir(sens) else []:
        ruta_s = os.path.join(sens, s)
        if not os.path.isdir(ruta_s):
            continue
        if s not in SENSORES:
            error(ruta_s, "sensor fuera del catálogo")
            continue
        total = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(ruta_s) for f in fs)
        if total > LIMITE_SENSOR:
            error(ruta_s, f"pesa {total / 2**20:.1f} MB (> 20 MB)")
        cap = os.path.join(ruta_s, "capturas")
        for esc in sorted(os.listdir(cap)) if os.path.isdir(cap) else []:
            if not ID.match(esc):
                error(os.path.join(cap, esc), "escenario con id inválido")
            for ses in sorted(os.listdir(os.path.join(cap, esc))):
                revisar_captura(os.path.join(cap, esc, ses))
        for carpeta, revisar in (("calibracion", revisar_calibracion), ("tiempos", revisar_tiempos)):
            d = os.path.join(ruta_s, carpeta)
            for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                if f.endswith(".json"):
                    revisar(os.path.join(d, f), s)
        mod = os.path.join(ruta_s, "modelos")
        for mid in sorted(os.listdir(mod)) if os.path.isdir(mod) else []:
            revisar_modelo(os.path.join(mod, mid), s)
    placas = os.path.join(BASE, "placas")
    for pid in sorted(os.listdir(placas)) if os.path.isdir(placas) else []:
        placa = os.path.join(placas, pid)
        if not ID.match(pid):
            error(placa, "id de placa inválido")
            continue
        for f in ("board.json", "pins.csv", "verificacion.json", "FALTANTES.md"):
            if not os.path.isfile(os.path.join(placa, f)):
                error(placa, f"falta {f}")
        if not os.path.isfile(os.path.join(placa, "images", "top.png")):
            avisos.append(f"{placa}: falta images/top.png (foto del dueño)")
    for a in avisos:
        print("AVISO", a)
    for e in errores:
        print("ERROR", e)
    print(f"{len(errores)} errores, {len(avisos)} avisos")
    sys.exit(1 if errores else 0)


if __name__ == "__main__":
    main()
