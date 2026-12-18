"""Etapa 20.5: compara la netlist de FirmLab con la que KiCad exporta del .kicad_sch generado.

Uso: python3 -I compare_netlists.py firmlab.net kicad.net
Las dos deben tener los mismos componentes y las mismas redes (cada una, el mismo conjunto de
pines). Lee los archivos con un lector de expresiones S mínimo: sin dependencias.
"""

import re
import sys


def parse(text):
    tokens = re.findall(r'"(?:\\.|[^"\\])*"|\(|\)|[^\s()"]+', text)
    stack = [[]]
    for t in tokens:
        if t == "(":
            stack.append([])
        elif t == ")":
            node = stack.pop()
            stack[-1].append(node)
        else:
            stack[-1].append(t[1:-1].replace('\\"', '"').replace("\\\\", "\\") if t.startswith('"') else t)
    return stack[0][0]


def find(node, key):
    return [c for c in node if isinstance(c, list) and c and c[0] == key]


def value(node, key):
    found = find(node, key)
    return found[0][1] if found and len(found[0]) > 1 else None


def summary(path):
    with open(path, encoding="utf-8") as f:
        tree = parse(f.read())
    comps = {value(c, "ref"): value(c, "value") for c in find(find(tree, "components")[0], "comp")}
    nets = {}
    for net in find(find(tree, "nets")[0], "net"):
        name = value(net, "name").lstrip("/")
        nets[name] = sorted((value(n, "ref"), value(n, "pin")) for n in find(net, "node"))
    return comps, nets


def main():
    ours, theirs = summary(sys.argv[1]), summary(sys.argv[2])
    problems = []
    if ours[0] != theirs[0]:
        problems.append(f"componentes: {sorted(set(ours[0].items()) ^ set(theirs[0].items()))}")
    # Etapa 26.3: a pin left free is a net of one pin (KiCad calls it unconnected-…): not a net.
    mine = {tuple(v) for v in ours[1].values() if len(v) > 1}
    kicad = {tuple(v) for k, v in theirs[1].items() if len(v) > 1 and not k.startswith("unconnected-")}
    if mine != kicad:
        problems.append(f"redes distintas: solo FirmLab {sorted(mine - kicad)[:3]}, solo KiCad {sorted(kicad - mine)[:3]}")
    # A net drawn with no label (the middle of a divider) gets KiCad's own name: Net-(R1-Pad2).
    auto = {tuple(v) for k, v in theirs[1].items() if k.startswith("Net-(")}
    names = {k for k, v in ours[1].items() if len(v) > 1 and tuple(v) not in auto} - {k for k in theirs[1]}
    if names:
        problems.append(f"nombres que KiCad no tiene: {sorted(names)[:5]}")
    print(f"{len(ours[0])} componentes, {len(ours[1])} redes: " + ("iguales" if not problems else "; ".join(problems)))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
