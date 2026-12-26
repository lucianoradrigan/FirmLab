"""Línea P, P1 y P4: compara con las librerías de KiCad el chip de cada pieza (module.json, forms.chip)
y los de los circuitos (packs/circuits/parts.json).

Uso, dentro de una imagen con KiCad: python3 -I check_chips.py packs
Comprueba que la huella existe y tiene justo los pines de la tabla, y que el símbolo oficial, si lo
hay, tiene los mismos números con los mismos nombres (los pines de un conector genérico, «Pin_1», no
llevan nombre propio). Sale con 1 si algo no coincide.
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
    return re.sub(r"_\{|[~{}/ ]", "", name).upper()


chips = {}
for part in sorted(os.listdir(f"{sys.argv[1]}/components")):
    path = f"{sys.argv[1]}/components/{part}/module.json"
    chip = json.load(open(path, encoding="utf-8")).get("forms", {}).get("chip") if os.path.exists(path) else None
    if chip:
        chips[part] = chip
for part, chip in json.load(open(f"{sys.argv[1]}/circuits/parts.json", encoding="utf-8")).items():
    chips[f"circuits/{part}"] = chip

bad = 0
for part, chip in chips.items():
    want = {p["num"]: p["name"] for p in chip["pins"]}
    faults = []
    lib, name = chip["footprint"].split(":")
    pads = set(re.findall(r'\(pad "([^"]+)"', open(f"{LIB}/footprints/{lib}.pretty/{name}.kicad_mod", encoding="utf-8").read()))
    if pads != set(want):
        faults.append(f"huella: sobran {sorted(set(want) - pads)}, faltan {sorted(pads - set(want))}")
    if chip.get("symbol"):
        body = symbol_text(chip.get("symbol"))
        pins = {num: name for name, num in re.findall(r'\(name "([^"]*)".*?\(number "([^"]*)"', body, re.S)}
        if set(pins) != set(want):
            faults.append(f"símbolo: números {sorted(set(pins) ^ set(want))}")
        faults += [f"pin {n}: «{want[n]}» aquí, «{pins[n]}» en KiCad" for n in want if n in pins and pins[n] != f"Pin_{n}" and plain(pins[n]) != plain(want[n])]
    print(f"{part}: {len(want)} pines, {'ok' if not faults else '; '.join(faults)}" + ("" if chip.get("symbol") else " (KiCad no trae su símbolo)"))
    bad |= bool(faults)
sys.exit(bad)
