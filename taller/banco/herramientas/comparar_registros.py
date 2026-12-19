"""Compara el registro I²C de un lab en la placa con el del mismo lab en FirmLab (sesión con la placa, H.2).

Uso:
    python3 -I herramientas/comparar_registros.py --placa <consola.txt> --firmlab <carpeta> --salida <comparacion.json>

<consola.txt>: lo que guardó leer_consola.py (líneas @I2C del registro de la H.1 y la salida del lab).
<carpeta>: lo que escribió firmlab_registro.mjs (registro.jsonl, consola.txt).

UN MISMO FORMATO PARA LOS DOS
    FirmLab anota cada mensaje I²C por separado (I2cBus.onTransaction): leer un registro son dos,
    «W reg» y «R reg datos». La placa anota una lectura de sensor_bus_t, que es una sola transacción
    con START repetido. Aquí, un «W» de FirmLab con solo el byte del registro seguido de un «R» a la
    misma dirección se juntan en un «R». Un sondeo (escaneo de SEN-01) es «P». Los tiempos son el
    comienzo de cada transacción, en µs desde la primera.

QUÉ COMPARA
    - la secuencia: dirección, operación, registro y ACK/NACK, alineadas (difflib); en un NACK solo
      la dirección, porque la placa sabe si quería leer o escribir y FirmLab no;
    - los tiempos: en las transacciones alineadas, cada espera (hueco ≥ 1 ms en alguno de los dos
      lados) con el veredicto de tiempos de D2: ±10 % bueno, ±25 % aceptable, si no pobre;
    - los valores: las líneas del lab (T=…, ax=…, …) quedan en el informe; el rango lo juzga quien
      llama, con el modelo medido.
"""

import argparse
import difflib
import json
import sys


def d2_tiempo(medido, simulado):
    """El veredicto de tiempos de D2 (pack-schema/src/sensor-fidelity.ts, timingVerdict)."""
    if medido <= 0:
        return "bueno" if simulado == medido else "pobre"
    rel = abs(simulado - medido) / medido
    return "bueno" if rel <= 0.1 else "aceptable" if rel <= 0.25 else "pobre"


def leer_placa(ruta):
    trans, consola, costo, perdidas = [], [], None, 0
    for linea in open(ruta, encoding="utf-8", errors="replace"):
        texto = linea.rstrip("\n").split("\t", 1)[-1]
        if texto.startswith("@I2C,"):
            c = texto.split(",")
            if len(c) < 9:
                continue
            fin, dur = int(c[1]), int(c[2])
            reg = None if c[5] == "-" else int(c[5], 16)
            op = "P" if reg is None else c[4]
            trans.append({"t": fin - dur, "dur": dur, "dir": int(c[3], 16), "op": op, "reg": reg,
                          "ack": c[6] == "ACK", "n": int(c[7]), "bytes": [int(b, 16) for b in c[8].split()] if c[8] else []})
        elif texto.startswith("@I2C_COSTO,"):
            _, n, suma, maximo = texto.split(",")
            costo = {"n": int(n), "medio_us": round(int(suma) / max(int(n), 1), 2), "max_us": int(maximo)}
        elif texto.startswith("@I2C_PERDIDAS,"):
            perdidas += int(texto.split(",")[1])
        elif not texto.startswith("@I2C"):
            consola.append(texto)
    return trans, consola, costo, perdidas


def leer_firmlab(carpeta):
    crudo = [json.loads(l) for l in open(f"{carpeta}/registro.jsonl", encoding="utf-8") if l.strip()]
    trans, i = [], 0
    while i < len(crudo):
        e = crudo[i]
        sig = crudo[i + 1] if i + 1 < len(crudo) else None
        if (e["op"] == "write" and e["ack"] and len(e["bytes"]) == 1 and sig is not None
                and sig["op"] == "read" and sig["address"] == e["address"]):
            trans.append({"t": e["at_us"], "dir": e["address"], "op": "R", "reg": e["bytes"][0], "ack": sig["ack"],
                          "n": len(sig["bytes"]), "bytes": sig["bytes"][:16]})
            i += 2
            continue
        if e["op"] == "write" and len(e["bytes"]) == 0:
            # Un sondeo, o una dirección que no respondió (no se llegó a mandar el registro).
            trans.append({"t": e["at_us"], "dir": e["address"], "op": "P" if e["ack"] else "?", "reg": None, "ack": e["ack"], "n": 0, "bytes": []})
        elif e["op"] == "write":
            trans.append({"t": e["at_us"], "dir": e["address"], "op": "W", "reg": e["bytes"][0], "ack": e["ack"],
                          "n": len(e["bytes"]) - 1, "bytes": e["bytes"][1:17]})
        else:
            trans.append({"t": e["at_us"], "dir": e["address"], "op": "R", "reg": e["reg"], "ack": e["ack"],
                          "n": len(e["bytes"]), "bytes": e["bytes"][:16]})
        i += 1
    consola = open(f"{carpeta}/consola.txt", encoding="utf-8").read().splitlines()
    return trans, consola


def clave(t):
    if not t["ack"]:
        return f"{t['dir']:02X} NACK"
    reg = "--" if t["reg"] is None else f"{t['reg']:02X}"
    return f"{t['dir']:02X} {t['op']} {reg}"


def relativo(trans):
    if not trans:
        return trans
    t0 = trans[0]["t"]
    return [dict(t, t=t["t"] - t0) for t in trans]


def comparar(placa, firmlab):
    a = [clave(t) for t in placa]
    b = [clave(t) for t in firmlab]
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    pares = [(i + k, j + k) for i, j, n in sm.get_matching_blocks() for k in range(n)]
    diferencias = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op != "equal":
            diferencias.append({"tipo": op, "placa": a[i1:i2][:12], "firmlab": b[j1:j2][:12], "en_placa": i1, "en_firmlab": j1})
    esperas = []
    for (i0, j0), (i1, j1) in zip(pares, pares[1:]):
        if i1 != i0 + 1 or j1 != j0 + 1:
            continue
        hp, hf = placa[i1]["t"] - placa[i0]["t"], firmlab[j1]["t"] - firmlab[j0]["t"]
        if max(hp, hf) >= 1000:
            esperas.append({"antes_de": a[i1], "placa_ms": round(hp / 1000, 3), "firmlab_ms": round(hf / 1000, 3),
                            "veredicto": d2_tiempo(hp, hf)})
    cuenta = {v: sum(1 for e in esperas if e["veredicto"] == v) for v in ("bueno", "aceptable", "pobre")}
    nack_p = [i for i, t in enumerate(placa) if not t["ack"]]
    nack_f = [j for j, t in enumerate(firmlab) if not t["ack"]]
    return {
        "transacciones": {"placa": len(a), "firmlab": len(b), "alineadas": len(pares)},
        "secuencia_igual": a == b,
        "parecido": round(sm.ratio(), 4),
        "nack": {"placa": len(nack_p), "firmlab": len(nack_f), "primeros_placa": [a[i] for i in nack_p[:5]],
                 "primeros_firmlab": [b[j] for j in nack_f[:5]]},
        "diferencias": diferencias[:20],
        "esperas": {"cuenta": cuenta, "peores": sorted(esperas, key=lambda e: -abs(e["placa_ms"] - e["firmlab_ms"]))[:15]},
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--placa", required=True)
    ap.add_argument("--firmlab", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--recortar-a-firmlab", action="store_true",
                    help="compara solo tantas transacciones de la placa como tiene FirmLab (la placa corrió más tiempo)")
    args = ap.parse_args()
    placa, consola_p, costo, perdidas = leer_placa(args.placa)
    firmlab, consola_f = leer_firmlab(args.firmlab)
    placa, firmlab = relativo(placa), relativo(firmlab)
    if args.recortar_a_firmlab:
        placa = placa[: len(firmlab)]
    r = comparar(placa, firmlab)
    r["registro_placa"] = {"costo_por_transaccion": costo, "perdidas": perdidas}
    r["consola"] = {"placa": [l for l in consola_p if l.strip()][:12], "firmlab": consola_f[:12]}
    with open(args.salida, "w", encoding="utf-8") as fh:
        json.dump(r, fh, indent=1, ensure_ascii=False)
    t = r["transacciones"]
    print(f"secuencia {'igual' if r['secuencia_igual'] else 'distinta'} (parecido {r['parecido']}); "
          f"placa {t['placa']}, FirmLab {t['firmlab']}, alineadas {t['alineadas']}; NACK placa {r['nack']['placa']} / FirmLab {r['nack']['firmlab']}; "
          f"esperas {r['esperas']['cuenta']}")


if __name__ == "__main__":
    sys.exit(main())
