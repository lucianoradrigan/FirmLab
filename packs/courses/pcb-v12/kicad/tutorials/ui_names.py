#!/usr/bin/env python3
"""Writes kicad-ui.json: the Spanish name KiCad 10 itself gives each menu, page and button that a
tutorial's `path` names (its own translation, /usr/share/kicad/internat/es/kicad.mo).

    python3 ui_names.py          fails if KiCad has no translation for a name

A name that KiCad's Spanish leaves in English is written as it is: that is what the reader sees.
"""
import gettext
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MO = Path("/usr/share/kicad/internat/es/kicad.mo")


def main() -> None:
    with MO.open("rb") as f:
        catalogue = {k: v for k, v in gettext.GNUTranslations(f)._catalog.items() if isinstance(k, str) and v}
    plain = lambda s: re.sub(r"&(?!&)", "", s).split("\t")[0]
    # The same word may come with and without its accelerator or dots: the exact one wins.
    names = {}
    for source, target in catalogue.items():
        source = source.split("\x04")[-1]
        names.setdefault(plain(source), plain(target))
    used = sorted({p for f in HERE.glob("*/steps.json") for s in json.loads(f.read_text())["steps"].values() for p in s.get("path", [])})
    missing = [u for u in used if u not in names]
    if missing:
        close = {m: [n for n in names if m.lower().rstrip("….") in n.lower()][:6] for m in missing}
        sys.exit(f"not a name of KiCad 10: {close}")
    (HERE / "kicad-ui.json").write_text(json.dumps({u: names[u] for u in used}, indent=1, ensure_ascii=False) + "\n")
    print(f"{len(used)} names")


if __name__ == "__main__":
    main()
