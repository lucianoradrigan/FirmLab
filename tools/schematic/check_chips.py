"""Línea P, P1: compara el chip de cada pieza (module.json, forms.chip) con las librerías de KiCad.

Uso, dentro de una imagen con KiCad: python3 -I check_chips.py packs/components
Comprueba que la huella existe y tiene justo los pines de la tabla, y que el símbolo oficial, si lo
hay, tiene los mismos números con los mismos nombres. Sale con 1 si algo no coincide.
"""

import json
import os
import re
import sys

LIB = os.environ.get("KICAD_LIBRARIES", "/usr/share/kicad")


def symbol_text(lib_id):
    """El bloque de un símbolo; si extiende a otro, también el del otro (de ahí salen los pines)."""
    lib, name = lib_id.split(":")
    text = open(f"{LIB}/symbols/{lib}.kicad_sym", encoding="utf-8").read()
    start = re.search(r'\n\t\(symbol "' + re.escape(name) + r'"', text)
    if not start:
        raise SystemExit(f"KiCad no trae el símbolo {lib_id}")
    end = text.find("\n\t)", start.end())
    body = text[start.start() : end]
    parent = re.search(r'\(extends "([^"]+)"\)', body)
    return symbol_text(f"{lib}:{parent.group(1)}") if parent else body


def plain(name):
    """Sin la barra de «activo en bajo» ni mayúsculas."""
    return re.sub(r"[~{}/ ]", "", name).upper()


bad = 0
for part in sorted(os.listdir(sys.argv[1])):
    path = f"{sys.argv[1]}/{part}/module.json"
    if not os.path.exists(path):
        continue
    chip = json.load(open(path, encoding="utf-8")).get("forms", {}).get("chip")
    if not chip:
        continue
    want = {p["num"]: p["name"] for p in chip["pins"]}
    faults = []
    lib, name = chip["footprint"].split(":")
    pads = set(re.findall(r'\(pad "([^"]+)"', open(f"{LIB}/footprints/{lib}.pretty/{name}.kicad_mod", encoding="utf-8").read()))
    if pads != set(want):
        faults.append(f"huella: sobran {sorted(set(want) - pads)}, faltan {sorted(pads - set(want))}")
    if chip["symbol"]:
        body = symbol_text(chip["symbol"])
        pins = {num: name for name, num in re.findall(r'\(name "([^"]*)".*?\(number "([^"]*)"', body, re.S)}
        if set(pins) != set(want):
            faults.append(f"símbolo: números {sorted(set(pins) ^ set(want))}")
        faults += [f"pin {n}: «{want[n]}» aquí, «{pins[n]}» en KiCad" for n in want if n in pins and plain(pins[n]) != plain(want[n])]
    print(f"{part}: {len(want)} pines, {'ok' if not faults else '; '.join(faults)}" + ("" if chip["symbol"] else " (KiCad no trae su símbolo)"))
    bad |= bool(faults)
sys.exit(bad)
