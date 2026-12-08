"""A local, offline index of KiCad's official libraries (symbols and footprints) and the
repo's component packs (packs/components), with a small ranked search over all of them.

Built once from /usr/share/kicad (a few seconds) and cached as JSON per KiCad version.
"""
from __future__ import annotations

import json
import re
import threading
from pathlib import Path

from .. import settings

PROP = re.compile(r'\(property "(Description|ki_keywords|Datasheet|Footprint|ki_fp_filters)" "((?:[^"\\]|\\.)*)"')
TOP_SYMBOL = re.compile(r'\n\t\(symbol "((?:[^"\\]|\\.)*)"\n')
EXTENDS = re.compile(r'\n\t\t\(extends "((?:[^"\\]|\\.)*)"\)')
DESCR = re.compile(r'\(descr "((?:[^"\\]|\\.)*)"\)')
TAGS = re.compile(r'\(tags "((?:[^"\\]|\\.)*)"\)')
MODEL = re.compile(r'\(model "?([^"\s)]+)"?')
PAD = re.compile(r"\n\t\(pad ")

_lock = threading.Lock()
_index: dict | None = None


def _unescape(s: str) -> str:
    return s.replace('\\"', '"').replace("\\\\", "\\")


def index_symbols(root: Path) -> list[dict]:
    out: list[dict] = []
    for path in sorted(root.glob("*.kicad_sym")):
        text = path.read_text(encoding="utf-8")
        starts = [(m.start(), _unescape(m.group(1))) for m in TOP_SYMBOL.finditer(text)]
        blocks = {}
        for (start, name), nxt in zip(starts, [*starts[1:], (len(text), "")]):
            blocks[name] = text[start : nxt[0]]
        for name, block in blocks.items():
            props = {k: _unescape(v) for k, v in PROP.findall(block)}
            parent = EXTENDS.search(block)
            pins = block.count("\n\t\t\t(pin ")
            if parent and parent.group(1) in blocks:
                base = blocks[parent.group(1)]
                pins = base.count("\n\t\t\t(pin ")
                inherited = {k: _unescape(v) for k, v in PROP.findall(base)}
                props = {**inherited, **{k: v for k, v in props.items() if v}}
            out.append({
                "kind": "symbol",
                "lib": path.stem,
                "name": name,
                "description": props.get("Description", ""),
                "keywords": props.get("ki_keywords", ""),
                "datasheet": "" if props.get("Datasheet", "~") == "~" else props.get("Datasheet", ""),
                "footprint": props.get("Footprint", ""),
                "filters": props.get("ki_fp_filters", ""),
                "pins": pins,
            })
    return out


def index_footprints(root: Path) -> list[dict]:
    out: list[dict] = []
    for lib in sorted(root.glob("*.pretty")):
        for path in sorted(lib.glob("*.kicad_mod")):
            text = path.read_text(encoding="utf-8", errors="replace")
            descr, tags, model = DESCR.search(text), TAGS.search(text), MODEL.search(text)
            out.append({
                "kind": "footprint",
                "lib": lib.stem,
                "name": path.stem,
                "description": _unescape(descr.group(1)) if descr else "",
                "keywords": _unescape(tags.group(1)) if tags else "",
                "pads": len(PAD.findall(text)),
                "model": model.group(1) if model else "",
            })
    return out


def load_components(root: Path) -> list[dict]:
    """The repo's own component packs: curated parts with their datasheet facts."""
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(root.glob("*/component.json"))]


def build(version: str) -> dict:
    return {
        "kicad": version,
        "symbols": index_symbols(settings.SYMBOLS),
        "footprints": index_footprints(settings.FOOTPRINTS),
    }


def get_index() -> dict:
    """The index for this KiCad, from the cache or built now (once per process)."""
    global _index
    with _lock:
        if _index is not None:
            return _index
        from ..kicad_check import kicad_version

        version = kicad_version()
        cache = settings.CACHE / f"parts-index-{re.sub(r'[^0-9A-Za-z.]', '_', version)}.json"
        if cache.exists():
            _index = json.loads(cache.read_text())
        else:
            _index = build(version)
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_text(json.dumps(_index))
        return _index


def _norm(s: str) -> str:
    return re.sub(r"[^0-9a-z]+", "", s.lower())


def score(entry: dict, tokens: list[str]) -> int:
    """0 unless every token appears in the name, keywords or description."""
    name = _norm(entry["name"])
    words = entry.get("keywords", "").lower() + " " + entry.get("description", "").lower()
    flat = _norm(words)
    total = 0
    for t in tokens:
        if name == t:
            total += 100
        elif name.startswith(t):
            total += 60
        elif t in name:
            total += 40
        elif t in _norm(entry.get("keywords", "")):
            total += 15
        elif t in flat:
            total += 8
        else:
            return 0
    return total - min(len(name), 40) // 8


def search(q: str, limit: int = 25) -> dict:
    tokens = [_norm(t) for t in q.split() if _norm(t)]
    if not tokens:
        return {"query": q, "components": [], "symbols": [], "footprints": []}
    idx = get_index()
    components = []
    for c in load_components(settings.COMPONENTS):
        hay = {"name": c["mpn"], "keywords": " ".join(c.get("keywords", [])), "description": c.get("description", "")}
        if score(hay, tokens):
            components.append(c)

    def ranked(entries: list[dict]) -> list[dict]:
        scored = [(score(e, tokens), e) for e in entries]
        return [e for s, e in sorted((x for x in scored if x[0]), key=lambda x: (-x[0], x[1]["lib"], x[1]["name"]))[:limit]]

    return {
        "query": q,
        "kicad": idx["kicad"],
        "components": components,
        "symbols": ranked(idx["symbols"]),
        "footprints": ranked(idx["footprints"]),
    }


def find_symbol(lib: str, name: str) -> dict | None:
    return next((s for s in get_index()["symbols"] if s["lib"] == lib and s["name"] == name), None)


def find_footprint(lib: str, name: str) -> dict | None:
    return next((f for f in get_index()["footprints"] if f["lib"] == lib and f["name"] == name), None)


def footprints_for(symbol: dict, limit: int = 12) -> list[dict]:
    """The symbol's default footprint first, then those its footprint filters accept."""
    out: list[dict] = []
    if symbol.get("footprint") and ":" in symbol["footprint"]:
        lib, name = symbol["footprint"].split(":", 1)
        fp = find_footprint(lib, name)
        if fp:
            out.append(fp)
    patterns = [p for p in symbol.get("filters", "").split() if p]
    if patterns:
        import fnmatch

        for fp in get_index()["footprints"]:
            if fp in out:
                continue
            if any(fnmatch.fnmatchcase(fp["name"], p) or fnmatch.fnmatchcase(f'{fp["lib"]}:{fp["name"]}', p)
                   for p in patterns):
                out.append(fp)
            if len(out) >= limit:
                break
    return out
