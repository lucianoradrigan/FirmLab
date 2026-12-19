"""Contrato v2 banco ↔ plataforma (Etapa 18.2): calibración (D1), veredicto (D2) y licencia (D3).

Lo usan calibrar.py (escribe las calibraciones), validar_entrega.py (las revisa) y, como script,
convierte las calibraciones del formato anterior sin perder datos:

    python -I herramientas/contrato_v2.py convertir entregas/sensores/*/calibracion/*.json

La decodificación es la de los drivers de los bloques (bme688.c read_calibration, bmm350.c
apply_otp) y la de sim-core (bme688CalibrationFromRegisters, bmm350Coefficients): los nombres de
`coeficientes` son los de sim-core. FirmLab tiene una prueba que compara las dos.
"""
import json
import struct
import sys

LICENCIA = "CC-BY-4.0"
ATRIBUCION = "Medido por Luciano Radrigan en una IM-V2 de InertialMetrics"


# ---- D1: calibración


def bloques(valores, bits):
    """{dirección: valor} → bloques de direcciones seguidas, en hex, con su dirección inicial."""
    out, corrida = [], []

    def cerrar():
        if corrida:
            out.append({
                "inicio": f"0x{corrida[0]:02x}",
                "ancho_bits": bits,
                "hex": " ".join(f"{valores[a]:0{bits // 4}x}" for a in corrida),
            })

    for a in sorted(valores):
        if corrida and a != corrida[-1] + 1:
            cerrar()
            corrida = []
        corrida.append(a)
    cerrar()
    return out


def valores_de(crudo):
    """Bloques → {dirección: valor}."""
    out = {}
    for b in crudo:
        inicio = int(b["inicio"], 16)
        for i, h in enumerate(b["hex"].split()):
            out[inicio + i] = int(h, 16)
    return out


def _s(v, bits):
    half = 1 << (bits - 1)
    return v - 2 * half if v >= half else v


def coeficientes_bme688(regs):
    b = lambda r: regs.get(r, 0) & 0xFF  # noqa: E731
    s8 = lambda r: _s(b(r), 8)  # noqa: E731
    u16 = lambda r: b(r) | (b(r + 1) << 8)  # noqa: E731
    s16 = lambda r: _s(u16(r), 16)  # noqa: E731
    return {
        "t1": u16(0xE9), "t2": s16(0x8A), "t3": s8(0x8C),
        "p1": u16(0x8E), "p2": s16(0x90), "p3": s8(0x92), "p4": s16(0x94), "p5": s16(0x96),
        "p6": s8(0x99), "p7": s8(0x98), "p8": s16(0x9C), "p9": s16(0x9E), "p10": b(0xA0),
        "h1": (b(0xE3) << 4) | (b(0xE2) & 0x0F), "h2": (b(0xE1) << 4) | (b(0xE2) >> 4),
        "h3": s8(0xE4), "h4": s8(0xE5), "h5": s8(0xE6), "h6": b(0xE7), "h7": s8(0xE8),
        "g1": s8(0xED), "g2": s16(0xEB), "g3": s8(0xEE),
        "resHeatVal": s8(0x00), "resHeatRange": (b(0x02) >> 4) & 0x03,
    }


def _f32(x):
    return struct.unpack("f", struct.pack("f", x))[0]


def coeficientes_bmm350(otp):
    w = lambda i: otp.get(i, 0) & 0xFFFF  # noqa: E731
    lo = lambda i: _s(w(i) & 0xFF, 8)  # noqa: E731
    hi = lambda i: _s((w(i) & 0xFF00) >> 8, 8)  # noqa: E731
    off_x = w(0x0E) & 0x0FFF
    off_y = ((w(0x0E) & 0xF000) >> 4) + (w(0x0F) & 0x00FF)
    off_z = (w(0x0F) & 0x0F00) + (w(0x10) & 0x00FF)
    f = _f32
    c = {
        "offset_x": _s(off_x, 12), "offset_y": _s(off_y, 12), "offset_z": _s(off_z, 12), "offset_t": f(lo(0x0D) / 5),
        "sens_x": f(hi(0x10) / 256), "sens_y": f(f(lo(0x11) / 256) + f(0.01)), "sens_z": f(hi(0x11) / 256),
        "sens_t": f(hi(0x0D) / 512),
        "tco_x": f(lo(0x12) / 32), "tco_y": f(lo(0x13) / 32), "tco_z": f(lo(0x14) / 32),
        "tcs_x": f(hi(0x12) / 16384), "tcs_y": f(hi(0x13) / 16384), "tcs_z": f(f(hi(0x14) / 16384) - f(0.0001)),
        "dut_t0": f(f(_s(w(0x18), 16) / 512) + 23),
        "cross_xy": f(lo(0x15) / 800), "cross_yx": f(hi(0x15) / 800), "cross_zx": f(lo(0x16) / 800),
        "cross_zy": f(hi(0x16) / 800),
    }
    return {k: float(v) for k, v in c.items()}


def calibracion(sensor, chip, fuente, valores, metodo, autores, licencia=LICENCIA, atribucion=ATRIBUCION):
    """Una calibración D1: `crudo` tal como se leyó y `coeficientes` con los nombres de sim-core."""
    bits = 16 if fuente == "otp" else 8
    coef = coeficientes_bmm350(valores) if sensor == "bmm350" else coeficientes_bme688(valores)
    return {
        "$schema": "../../../../packages/pack-schema/schema/calibration.schema.json",
        "formato": 1,
        "sensor": sensor,
        "chip": chip,
        "fuente": fuente,
        "metodo": metodo,
        "crudo": bloques(valores, bits),
        "coeficientes": coef,
        "autores": autores,
        "licencia": licencia,
        "atribucion": atribucion,
    }


def convertir(dato):
    """Del formato anterior (registros por dirección u otp de 32 palabras) a D1, sin perder datos."""
    if "crudo" in dato:
        return dato
    metodo = dato.get("fuente")
    if "registros" in dato:
        valores = {int(k, 16): v for k, v in dato["registros"].items()}
        fuente = "nvm"
    elif "otp" in dato:
        # Del primer al último valor distinto de 0: el banco publica solo las palabras que usa la
        # compensación (0x0D–0x18) y deja el resto en 0 a propósito (pueden identificar al chip).
        usadas = [i for i, v in enumerate(dato["otp"]) if v]
        valores = {i: dato["otp"][i] for i in range(min(usadas), max(usadas) + 1)} if usadas else {}
        fuente = "otp"
    else:
        raise ValueError("ni registros ni otp")
    out = calibracion(dato["sensor"], dato["chip"], fuente, valores, metodo, dato.get("autores") or ["Luciano Radrigan"],
                      dato.get("licencia") or LICENCIA)
    if "$schema" in dato:
        out["$schema"] = dato["$schema"]
    return out


def revisar_calibracion(dato):
    """Los problemas de una calibración D1 (lista vacía si está bien)."""
    p = []
    for c in ("formato", "sensor", "chip", "fuente", "crudo", "coeficientes"):
        if c not in dato:
            p.append(f"falta «{c}»")
    if p:
        return p
    if dato["fuente"] not in ("nvm", "otp"):
        p.append("fuente no es nvm ni otp")
    bits = 16 if dato["fuente"] == "otp" else 8
    for b in dato["crudo"]:
        if b.get("ancho_bits") != bits:
            p.append(f"bloque {b.get('inicio')} con ancho {b.get('ancho_bits')}, se esperaba {bits}")
    esperado = (coeficientes_bmm350 if dato["sensor"] == "bmm350" else coeficientes_bme688)(valores_de(dato["crudo"]))
    for k, v in esperado.items():
        if abs(dato["coeficientes"].get(k, float("nan")) - v) > 1e-9 * max(1, abs(v)):
            p.append(f"coeficiente {k}: {dato['coeficientes'].get(k)} no es lo que da el crudo ({v})")
    return p


# ---- D2: veredicto


def veredicto_conversion(max_lsb):
    return "bueno" if abs(max_lsb) <= 1 else "pobre"


def _dentro(v, lo, hi):
    return v is None or lo <= v <= hi


# D2.1 (contrato v2.1, Etapa 21.1): en reposo, el error medio puede llegar a la tolerancia de la hoja de datos.
ESCENARIOS_REPOSO = ("quieto", "reposo")
_TOLERANCIAS = None


def tolerancia_reposo(sensor, magnitud, escenario):
    """La tolerancia de la hoja de datos (herramientas/tolerancias_reposo.json) si el escenario es de
    reposo y el sensor la declara para esa magnitud; si no, None."""
    global _TOLERANCIAS
    if escenario not in ESCENARIOS_REPOSO:
        return None
    if _TOLERANCIAS is None:
        import os
        ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tolerancias_reposo.json")
        with open(ruta, encoding="utf-8") as fh:
            _TOLERANCIAS = json.load(fh)["sensores"]
    for t in _TOLERANCIAS.get(sensor, []):
        if magnitud in t["magnitudes"]:
            return t["valor"]
    return None


def veredicto_estadistico(m, imu, tolerancia=None):
    """|error_medio| ≤ 0,1·sd_real, razon_sd 0,8–1,25 y, en el IMU, razon_allan_1s 0,7–1,4 = bueno;
    el doble de cada margen = aceptable (0,2·sd_real, 0,6–1,5, 0,4–1,8); si no, pobre.
    D2.1: con `tolerancia` (solo en reposo), la cota del error medio es max(0,1·sd_real, tolerancia)."""
    err = abs(m["error_medio"])
    allan = m.get("razon_allan_1s") if imu else None
    cota = max(0.1 * m["sd_real"], tolerancia or 0)
    if err <= cota and _dentro(m.get("razon_sd"), 0.8, 1.25) and _dentro(allan, 0.7, 1.4):
        return "bueno"
    if err <= 2 * cota and _dentro(m.get("razon_sd"), 0.6, 1.5) and _dentro(allan, 0.4, 1.8):
        return "aceptable"
    return "pobre"


def veredicto_tiempo(medido, simulado):
    rel = abs(simulado - medido) / medido
    return "bueno" if rel <= 0.1 else "aceptable" if rel <= 0.25 else "pobre"


def peor(vs):
    return "pobre" if "pobre" in vs else "aceptable" if "aceptable" in vs else "bueno"


def main():
    if len(sys.argv) < 3 or sys.argv[1] != "convertir":
        sys.exit(__doc__)
    for ruta in sys.argv[2:]:
        dato = json.load(open(ruta, encoding="utf-8"))
        nuevo = convertir(dato)
        problemas = revisar_calibracion(nuevo)
        if problemas:
            sys.exit(f"{ruta}: {problemas}")
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(nuevo, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        print(ruta)


if __name__ == "__main__":
    main()
