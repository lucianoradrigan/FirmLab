"""A board kit's first draft from an Eagle or Fusion Electronics design (docs/board-kit.md §2).

    python3 -I tools/kit/eagle_kit.py <board.brd> --mcu esp32s3 --mcu-ref U1 --sch <file.sch> \
        --headers J9,J15,J16 --out <folder> [--alias TXD0=GPIO43,RXD0=GPIO44]

Reads the board (.brd) and, for the MCU's pin names, the schematic (.sch): both are Eagle XML. A
Fusion 360 archive (.f3z) holds them: unzip it, then unzip its .fbrd and .fsch, and they are in
`electron.BlobParts/ExtFile.*.brd` and `.sch`. Nothing in the design is executed or trusted: it is
only parsed as XML.

Writes, in <folder>:
- `mcu-pins.csv`: every MCU pin, its net and what the net reaches (through a series resistor too);
- `pins.csv` and `headers.json`: the connectors named in --headers, in the kit's format; their pin
  types and MCU pins are guessed from the nets and must be checked by hand;
- `parts.json`: every component, its value, package, side and centre in the board frame (mm,
  origin at the PCB's centre, x right, z down the top view), for callouts and anchors;
- `top.svg`: a top view (outline, pads, silkscreen, names) for `images.top`;
- `report.md`: what was guessed and what is left to check.

The MCU pin names are checked against packs/mcus/<mcu>/mcu.json. Names the schematic gives
differently (ESP32's TXD0 is GPIO43) go in --alias.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
GND = re.compile(r"^(A|D|P)?GND\w*$|^VSS\w*$", re.I)
POWER = re.compile(r"^(\+?\d+V\d*|\d+V\d+|VCC\w*|VDD\w*|VBAT\w*|VBUS|VIN|PWR_IN|\d+V_?\w*|3V3\w*|5V\w*)$", re.I)
SERIES_MAX_OHMS = 1000  # a resistor up to this is taken as a series resistor, not a pull


def volts(net: str) -> str:
    m = re.match(r"^\+?(\d+)V(\d*)", net, re.I)
    return f"{m.group(1)}.{m.group(2)}" if m and m.group(2) else (m.group(1) if m else "")


def ohms(value: str) -> float | None:
    m = re.match(r"^(\d+(?:\.\d+)?)([kKmM]?)(\d*)$", value or "")
    if not m:
        return None
    base = float(m.group(1) + ("." + m.group(3) if m.group(3) else ""))
    return base * {"": 1, "k": 1e3, "K": 1e3, "m": 1e6, "M": 1e6}[m.group(2)]


def rot(spec: str | None) -> tuple[bool, float]:
    """Eagle's "MR90": mirrored (bottom side) and the angle in degrees."""
    spec = spec or "R0"
    return spec.startswith("M"), float(re.sub(r"^[MS]*R", "", spec) or 0)


def place(x: float, y: float, mirror: bool, angle: float, ex: float, ey: float) -> tuple[float, float]:
    if mirror:
        x = -x
    a = math.radians(angle)
    return ex + x * math.cos(a) - y * math.sin(a), ey + x * math.sin(a) + y * math.cos(a)


class Design:
    def __init__(self, brd: Path, sch: Path | None) -> None:
        root = ET.parse(brd).getroot()
        self.packages = {}
        for lib in root.iter("library"):
            for p in lib.iter("package"):
                self.packages[(lib.get("name"), p.get("name"))] = p
                self.packages.setdefault((None, p.get("name")), p)
        self.elements = {e.get("name"): e for e in root.iter("element")}
        self.nets: dict[str, list[tuple[str, str]]] = defaultdict(list)
        self.pad_net: dict[tuple[str, str], str] = {}
        for s in root.iter("signal"):
            for c in s.findall("contactref"):
                self.nets[s.get("name")].append((c.get("element"), c.get("pad")))
                self.pad_net[(c.get("element"), c.get("pad"))] = s.get("name")
        xs, ys = [], []
        plain = root.find(".//plain")
        self.outline = []
        for w in (plain.iter("wire") if plain is not None else []):
            if w.get("layer") == "20":
                seg = [float(w.get(k)) for k in ("x1", "y1", "x2", "y2")]
                self.outline.append(seg)
                xs += seg[0::2]
                ys += seg[1::2]
        if not xs:
            raise SystemExit("no board outline (layer 20, Dimension) in the .brd")
        self.x0, self.x1, self.y0, self.y1 = min(xs), max(xs), min(ys), max(ys)
        self.width, self.height = self.x1 - self.x0, self.y1 - self.y0
        self.pin_names: dict[str, dict[str, str]] = {}  # element → pad → pin name
        if sch:
            self._pins_from(ET.parse(sch).getroot())

    def _pins_from(self, sch: ET.Element) -> None:
        sets = {}
        for lib in sch.iter("library"):
            for ds in lib.iter("deviceset"):
                for dev in ds.iter("device"):
                    sets[(lib.get("name"), ds.get("name"), dev.get("name") or "")] = {
                        c.get("pad"): c.get("pin") for c in dev.iter("connect")}
        for part in sch.iter("part"):
            key = (part.get("library"), part.get("deviceset"), part.get("device") or "")
            if key in sets:
                self.pin_names[part.get("name")] = sets[key]

    def package(self, ref: str) -> ET.Element:
        e = self.elements[ref]
        pkg = self.packages.get((e.get("library"), e.get("package")))
        return pkg if pkg is not None else self.packages[(None, e.get("package"))]

    def pads(self, ref: str) -> list[tuple[str, float, float]]:
        """Every pad of a component, in board coordinates (Eagle: mm, y up)."""
        e = self.elements[ref]
        mirror, angle = rot(e.get("rot"))
        out = []
        for p in list(self.package(ref).iter("pad")) + list(self.package(ref).iter("smd")):
            x, y = place(float(p.get("x")), float(p.get("y")), mirror, angle, float(e.get("x")), float(e.get("y")))
            out.append((p.get("name"), x, y))
        return out

    def frame(self, x: float, y: float) -> tuple[float, float]:
        """Board frame (docs/board-kit.md): mm from the PCB's centre, x right, z down the top view."""
        return round(x - (self.x0 + self.width / 2), 2), round((self.y0 + self.height / 2) - y, 2)

    def from_top_left(self, x: float, y: float) -> tuple[float, float]:
        return round(x - self.x0, 2), round(self.y1 - y, 2)


def mcu_pin_names(mcu: str) -> set[str]:
    path = REPO / "packs" / "mcus" / mcu / "mcu.json"
    if not path.exists():
        raise SystemExit(f"no MCU pack {path.relative_to(REPO)}")
    return {p["name"] for p in json.loads(path.read_text(encoding="utf-8"))["pins"]}


def gpio_name(pin: str, aliases: dict[str, str], known: set[str]) -> str | None:
    if pin in aliases:
        return aliases[pin]
    if pin in known:
        return pin
    m = re.match(r"^(?:GPIO|IO|P)(\d+)$", pin)
    if m and f"GPIO{int(m.group(1))}" in known:
        return f"GPIO{int(m.group(1))}"
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("brd", type=Path)
    ap.add_argument("--sch", type=Path, help="the schematic, for the MCU's pin names")
    ap.add_argument("--mcu", required=True, help="MCU pack id (packs/mcus/<id>)")
    ap.add_argument("--mcu-ref", required=True, help="the MCU's reference on the board (U1)")
    ap.add_argument("--headers", default="", help="connectors for pins.csv, comma-separated (J1,J2)")
    ap.add_argument("--alias", default="", help="pin names to rename, NAME=GPIOn,…")
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()

    d = Design(a.brd, a.sch)
    if a.mcu_ref not in d.elements:
        raise SystemExit(f"no component {a.mcu_ref} on the board")
    known = mcu_pin_names(a.mcu)
    aliases = dict(kv.split("=", 1) for kv in a.alias.split(",") if kv)
    names = d.pin_names.get(a.mcu_ref, {})
    if not names:
        print(f"warning: no pin names for {a.mcu_ref} (no --sch, or its part is not in it): pads are used", file=sys.stderr)
    a.out.mkdir(parents=True, exist_ok=True)
    issues: list[str] = []

    # MCU pin → net, and nets one series resistor away.
    net_gpio: dict[str, str] = {}
    rows = []
    for ref, pad in sorted(((r, p) for (r, p) in d.pad_net if r == a.mcu_ref), key=lambda rp: (len(rp[1]), rp[1])):
        net = d.pad_net[(ref, pad)]
        pin = names.get(pad, pad)
        gpio = gpio_name(pin, aliases, known)
        others = [f"{r}.{p}" for r, p in d.nets[net] if r != ref]
        rows.append({"pad": pad, "pin": pin, "mcu_pin": gpio or "", "net": net, "reaches": " ".join(others)})
        if gpio and not GND.match(net) and not POWER.match(net):
            net_gpio[net] = gpio
    series: dict[str, tuple[str, str]] = {}
    for ref, e in d.elements.items():
        val = ohms(e.get("value") or "")
        if not ref.startswith("R") or val is None or val > SERIES_MAX_OHMS:
            continue
        ends = [d.pad_net.get((ref, p)) for p in ("1", "2")]
        for i in (0, 1):
            other = ends[1 - i]
            if ends[i] in net_gpio and other and other not in net_gpio and not GND.match(other) and not POWER.match(other):
                series[other] = (net_gpio[ends[i]], f"{ref} ({e.get('value')})")
    with open(a.out / "mcu-pins.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, lineterminator="\n", fieldnames=["pad", "pin", "mcu_pin", "net", "reaches"])
        w.writeheader()
        w.writerows(rows)

    # Connectors → headers.json and pins.csv.
    headers, pins = [], []
    for ref in [h for h in a.headers.split(",") if h]:
        if ref not in d.elements:
            issues.append(f"{ref}: not on the board")
            continue
        pads = [p for p in d.pads(ref) if re.fullmatch(r"\d+", p[0])]
        if not pads:
            issues.append(f"{ref}: no numbered pads")
            continue
        pads.sort(key=lambda p: int(p[0]))
        p1 = pads[0]
        # Rows: pads split by their distance across the line through pin 1 and the last pad of row 1.
        along = (pads[1][1] - p1[1], pads[1][2] - p1[2]) if len(pads) > 1 else (1.0, 0.0)
        norm = math.hypot(*along) or 1.0
        ux, uy = along[0] / norm, along[1] / norm
        across = sorted({round(-(x - p1[1]) * uy + (y - p1[2]) * ux, 1) for _, x, y in pads})
        two = len(across) > 1
        pitch = round(min((math.hypot(b[1] - a_[1], b[2] - a_[2]) for a_, b in zip(pads, pads[1:])), default=2.54), 2)
        px, py = d.from_top_left(p1[1], p1[2])
        edges = {"left": px, "right": d.width - px, "top": py, "bottom": d.height - py}
        side = min(edges, key=edges.get)
        headers.append({"id": ref, "rows": 2 if two else 1, "pitch_mm": pitch, "side": side,
                        "position": {"x": px, "y": py}})
        for i, (name, x, y) in enumerate(pads):
            net = d.pad_net.get((ref, name), "")
            row = across.index(round(-(x - p1[1]) * uy + (y - p1[2]) * ux, 1)) + 1 if two else ""
            col = sum(1 for n, xx, yy in pads[: i + 1] if (across.index(round(-(xx - p1[1]) * uy + (yy - p1[2]) * ux, 1)) + 1 if two else "") == row) if two else ""
            gpio, note = net_gpio.get(net), ""
            if not gpio and net in series:
                gpio, via = series[net]
                note = f"through {via}"
            if not net:
                kind, label = "nc", "NC"
            elif GND.match(net):
                kind, label = "gnd", "GND"
            elif POWER.match(net):
                kind, label = "power", net
            elif gpio:
                kind, label = "io", net if not net.startswith("N$") else gpio
            else:
                kind, label = "nc", net if not net.startswith("N$") else "NC"
                reach = [f"{r}.{p}" for r, p in d.nets.get(net, []) if r != ref]
                note = f"net {net}: {' '.join(reach)}" if reach else ""
                if reach:
                    issues.append(f"{ref} pin {name}: net {net} reaches {' '.join(reach)} but no MCU pin; typed nc, check it")
            pins.append({"header": ref, "position": i + 1 if not two else name, "row": row, "col": col,
                         "label": label, "mcu_pin": gpio or "", "type": kind,
                         "voltage": volts(net) if kind == "power" else "", "notes": note})
    with open(a.out / "pins.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, lineterminator="\n", fieldnames=["header", "position", "row", "col", "label", "mcu_pin", "type", "voltage", "notes"])
        w.writeheader()
        w.writerows(pins)
    (a.out / "headers.json").write_text(json.dumps(headers, indent=2) + "\n", encoding="utf-8")

    # Components, in the board frame.
    parts = []
    for ref, e in sorted(d.elements.items()):
        mirror, _ = rot(e.get("rot"))
        x, z = d.frame(float(e.get("x")), float(e.get("y")))
        parts.append({"ref": ref, "value": e.get("value") or "", "package": e.get("package"),
                      "side": "bottom" if mirror else "top", "at": [x, z]})
    (a.out / "parts.json").write_text(json.dumps(parts, indent=1) + "\n", encoding="utf-8")

    (a.out / "top.svg").write_text(svg(d), encoding="utf-8")
    report = [f"# Draft kit from {a.brd.name}", "",
              f"- Board outline: {d.width:.2f} × {d.height:.2f} mm (`dimensions`).",
              f"- MCU {a.mcu_ref}: {len(rows)} pads, {len(net_gpio)} wired to signals (`mcu-pins.csv`).",
              f"- Connectors: {', '.join(h['id'] for h in headers) or 'none'} (`headers.json`, `pins.csv`).",
              "", "## To check by hand", ""]
    report += [f"- {i}" for i in issues] or ["- nothing flagged"]
    report += ["- Every pin type and label: they are guessed from net names.",
               "- Which header edge `side` should be: the nearest edge was taken."]
    (a.out / "report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    print(f"{a.out}: mcu-pins.csv, pins.csv ({len(pins)} pins), headers.json, parts.json ({len(parts)}), top.svg, report.md")


def svg(d: Design) -> str:
    """Top view: outline, top pads, top silkscreen (layer 21) and component names. No scripts."""
    s = 10  # px per mm
    W, H = d.width * s, d.height * s

    def P(x: float, y: float) -> str:
        return f"{(x - d.x0) * s:.1f},{(d.y1 - y) * s:.1f}"

    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.0f}" viewBox="0 0 {W:.0f} {H:.0f}">',
           f'<rect width="{W:.0f}" height="{H:.0f}" fill="#0f3d2a"/>']
    for x1, y1, x2, y2 in d.outline:
        out.append(f'<line x1="{(x1 - d.x0) * s:.1f}" y1="{(d.y1 - y1) * s:.1f}" x2="{(x2 - d.x0) * s:.1f}" y2="{(d.y1 - y2) * s:.1f}" stroke="#c8d6c0" stroke-width="3"/>')
    labels = []
    for ref, e in d.elements.items():
        mirror, angle = rot(e.get("rot"))
        if mirror:
            continue
        ex, ey = float(e.get("x")), float(e.get("y"))
        pkg = d.package(ref)
        for p in pkg.iter("smd"):
            cx, cy = place(float(p.get("x")), float(p.get("y")), False, angle, ex, ey)
            dx, dy = float(p.get("dx")), float(p.get("dy"))
            a = (angle + float(re.sub(r"^[MS]*R", "", p.get("rot") or "R0") or 0)) % 180
            if a in (90.0,):
                dx, dy = dy, dx
            out.append(f'<rect x="{(cx - d.x0 - dx / 2) * s:.1f}" y="{(d.y1 - cy - dy / 2) * s:.1f}" width="{dx * s:.1f}" height="{dy * s:.1f}" fill="#d4a94a"/>')
        for p in pkg.iter("pad"):
            cx, cy = place(float(p.get("x")), float(p.get("y")), False, angle, ex, ey)
            r = float(p.get("diameter") or float(p.get("drill")) * 1.8) / 2
            out.append(f'<circle cx="{(cx - d.x0) * s:.1f}" cy="{(d.y1 - cy) * s:.1f}" r="{r * s:.1f}" fill="#d4a94a"/>')
        for w in pkg.iter("wire"):
            if w.get("layer") != "21":
                continue
            a1 = place(float(w.get("x1")), float(w.get("y1")), False, angle, ex, ey)
            a2 = place(float(w.get("x2")), float(w.get("y2")), False, angle, ex, ey)
            out.append(f'<line x1="{(a1[0] - d.x0) * s:.1f}" y1="{(d.y1 - a1[1]) * s:.1f}" x2="{(a2[0] - d.x0) * s:.1f}" y2="{(d.y1 - a2[1]) * s:.1f}" stroke="#f2f2f2" stroke-width="1.5"/>')
        if not ref.startswith(("C", "R", "L", "TP")) and len(list(pkg.iter("smd"))) + len(list(pkg.iter("pad"))) > 2:
            labels.append(f'<text x="{(ex - d.x0) * s:.1f}" y="{(d.y1 - ey) * s:.1f}" font-family="sans-serif" font-size="22" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">{ref}</text>')
    out += labels
    out.append("</svg>")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    main()
