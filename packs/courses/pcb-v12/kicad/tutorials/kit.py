"""Designs of the visual tutorials: a schematic of one or more sheets, and the board KiCad makes from it.

The parts, their nets and their places are written by hand in each tutorial's states.py. Everything
else is KiCad's: the symbols and footprints come from its libraries, the pads' nets from the netlist
kicad-cli exports from the schematic (as «Update PCB from Schematic» does), and ERC and DRC judge the
result. route() draws the tracks a tutorial does not care about; the ones it teaches go by hand.
"""
from __future__ import annotations

import dataclasses
import heapq
import math
import re
import subprocess
import tempfile
from collections.abc import Callable, Iterable
from pathlib import Path

import generate as g
import pcbnew

MM = pcbnew.FromMM
Point = tuple[float, float]
LIB = {"F": pcbnew.F_Cu, "B": pcbnew.B_Cu, "1": pcbnew.In1_Cu, "2": pcbnew.In2_Cu}
#: Rail → symbol of KiCad's power library.
RAILS = {"GND": "GND", "3V3": "+3V3", "+3V3": "+3V3", "+5V": "+5V", "VBUS": "VBUS", "+BATT": "+BATT", "+12V": "+12V", "+24V": "+24V"}


# ---------------------------------------------------------------------------- symbols
def symbol(lib_id: str, project_libs: dict[str, str] | None = None) -> tuple[str, list]:
    """A library's symbol for the sheet's cache, with what it inherits from its parent."""
    lib, name = lib_id.split(":")
    if project_libs and lib in project_libs:
        text = project_libs[lib]
    else:
        text = g.LIB_TEXT.setdefault(lib, (g.SYMBOLS / f"{lib}.kicad_sym").read_text())

    def block(n: str) -> str:
        m = re.search(r'\n\t\(symbol "' + re.escape(n) + '"\n', text)
        if not m:
            raise KeyError(f"{lib}:{n}")
        return g.raw_block(text, m.start() + 2)

    def whole(n: str) -> str:
        own = block(n)
        parent = re.search(r'\(extends "([^"]+)"\)', own[:400])
        if not parent:
            return own
        base = whole(parent[1])
        base = base.replace(f'(symbol "{parent[1]}"', f'(symbol "{n}"', 1).replace(f'(symbol "{parent[1]}_', f'(symbol "{n}_')
        for m in re.finditer(r'\n\t\t\(property "([^"]+)"', own):
            mine = g.raw_block(own, m.start() + 3)
            at = re.search(r'\n\t\t\(property "' + re.escape(m[1]) + '"', base)
            if at:
                theirs = g.raw_block(base, at.start() + 3)
                base = base.replace(theirs, mine, 1)
            else:
                first = re.search(r'\n\t\t\(symbol "', base)
                assert first
                base = base[: first.start()] + "\n\t\t" + mine + base[first.start():]
        return base

    own = whole(name)
    return own.replace(f'(symbol "{name}"', f'(symbol "{lib_id}"', 1), g.parse(own)


def field(tree: list, name: str) -> str:
    for n in tree:
        if isinstance(n, list) and n[0] == "property" and n[1][1] == name:
            return n[2][1]
    return ""


# ---------------------------------------------------------------------------- schematic
@dataclasses.dataclass
class Part:
    sym: str
    value: str
    fp: str
    at: Point
    nets: dict[str, str]
    rot: float = 0
    #: where the reference and value go, from the symbol's place
    text: Point = (3.81, 0)
    dnp: bool = False
    #: False for what is copper and nothing else, such as a test point
    bom: bool = True
    fields: dict[str, str] = dataclasses.field(default_factory=dict)
    stub: float = 2.54
    stubs: dict[str, float] = dataclasses.field(default_factory=dict)


@dataclasses.dataclass
class Child:
    """A hierarchical sheet on its parent: pins by side, top to bottom, name → direction."""

    file: str
    at: Point
    size: Point
    left: dict[str, str] = dataclasses.field(default_factory=dict)
    right: dict[str, str] = dataclasses.field(default_factory=dict)

    def pins(self) -> dict[str, tuple[Point, str, bool]]:
        out = {}
        for side, x in ((self.left, self.at[0]), (self.right, self.at[0] + self.size[0])):
            for i, (n, d) in enumerate(side.items()):
                out[n] = ((x, round(self.at[1] + 5.08 * (i + 1), 2)), d, side is self.right)
        return out


@dataclasses.dataclass
class Sheet:
    title: str
    parts: dict[str, Part] = dataclasses.field(default_factory=dict)
    children: dict[str, Child] = dataclasses.field(default_factory=dict)
    #: Hierarchical labels of this sheet: net → (direction, place, "right" if the flag looks to the right).
    #: On a wire it is left there; elsewhere it gets a stub with the net's own label or symbol.
    ports: dict[str, tuple] = dataclasses.field(default_factory=dict)
    #: Wires drawn on purpose: points, "R1.2" (a pin) or "Power.3V3" (a sheet's pin).
    wires: list[list[Point | str]] = dataclasses.field(default_factory=list)
    labels: list[tuple[str, Point, str]] = dataclasses.field(default_factory=list)
    #: Rails fed from outside, that ERC must be told about: rail → where to draw the flag.
    flags: dict[str, Point] = dataclasses.field(default_factory=dict)
    notes: list[tuple[Point, str]] = dataclasses.field(default_factory=list)
    paper: str = "A4"
    #: The nets drawn with a power symbol; any other gets a label.
    rails: frozenset[str] = frozenset(RAILS)


def _eff(size: float = 1.27, justify: str = "") -> str:
    return f"(effects (font (size {size} {size}))" + (f" (justify {justify})" if justify else "") + ")"


def sheets(project: str, root: Sheet, children: dict[str, Sheet] | None = None, libs: dict[str, str] | None = None,
           rev: str = "1", company: str = "FirmLab · PCB handbook v12 (MIT)") -> tuple[str, dict[str, str]]:
    """The root .kicad_sch, and the other sheets by file name."""
    children = children or {}
    root_id = g.uid(project, "root")
    counter = {"n": 0}
    out = {}
    main = _sheet(project, root, root_id, f"/{root_id}", counter, libs, rev, company, is_root=True)
    for name, c in root.children.items():
        path = f"/{root_id}/{g.uid(project, 'sheet', name)}"
        out[c.file] = _sheet(project, children[name], g.uid(project, "file", name), path, counter, libs, rev, company, is_root=False)
    return main, out


def _sheet(project: str, s: Sheet, sheet_id: str, path: str, counter: dict[str, int], libs, rev, company, is_root: bool) -> str:
    q, fmt, uid = g.q, g.fmt, g.uid
    caches: dict[str, str] = {}
    trees: dict[str, list] = {}
    body: list[str] = []
    ends: list[Point] = []
    segments: list[tuple[Point, Point]] = []
    pin_at: dict[str, Point] = {}
    outward_of: dict[str, float] = {}

    def prop(name, value, at, hide=False, angle=0.0, justify=""):
        hidden = " (hide yes)" if hide else ""
        return f"\t\t(property {q(name)} {q(value)} (at {fmt(at[0])} {fmt(at[1])} {fmt(angle)}){hidden} {_eff(1.27, justify)})"

    def sym(lib_id, ref, value, footprint, at, angle, power=False, value_at=None, text=(3.81, 0.0), dnp=False, bom=True, fields=None):
        if lib_id not in caches:
            caches[lib_id], trees[lib_id] = symbol(lib_id, libs)
        tree = trees[lib_id]
        yes = "no" if power else "yes"
        # Fields turn with the symbol: ask for the angle that leaves them horizontal.
        level = 0 if angle % 180 == 0 else 90
        lines = [f"\t(symbol (lib_id {q(lib_id)}) (at {fmt(at[0])} {fmt(at[1])} {fmt(angle)}) (unit 1)",
                 f"\t\t(exclude_from_sim no) (in_bom {yes if bom else 'no'}) (on_board {yes}) (dnp {'yes' if dnp else 'no'})",
                 f"\t\t(uuid {q(uid(project, 'sym', ref))})",
                 prop("Reference", ref, (at[0] + text[0], at[1] + text[1] - 1.27), power, level, "left"),
                 prop("Value", value, value_at or (at[0] + text[0], at[1] + text[1] + 1.27), power and value_at is None, level, "" if value_at else "left"),
                 prop("Footprint", footprint, at, True), prop("Datasheet", field(tree, "Datasheet"), at, True),
                 prop("Description", field(tree, "Description"), at, True)]
        lines += [prop(k, v, at, True) for k, v in (fields or {}).items()]
        lines += [f"\t\t(pin {q(n)} (uuid {q(uid(project, 'pin', ref, n))}))" for n in g.pins_of(tree)]
        lines += [f"\t\t(instances (project {q(project)} (path {q(path)} (reference {q(ref)}) (unit 1))))", "\t)"]
        body.append("\n".join(lines))

    def wire(a: Point, b: Point) -> None:
        if a == b:
            return
        segments.append((a, b))
        body.append(f"\t(wire (pts (xy {fmt(a[0])} {fmt(a[1])}) (xy {fmt(b[0])} {fmt(b[1])})) (stroke (width 0) (type default)) "
                    f"(uuid {q(uid(project, 'wire', sheet_id, a, b))}))")

    def rail(net: str, at: Point, outward: float) -> None:
        counter["n"] += 1
        base = 270 if net == "GND" else 90
        rad = math.radians(outward)
        reach = 3.8 if round(outward) % 180 else 5.6
        sym(f"power:{RAILS[net]}", f"#PWR{counter['n']:03d}", RAILS[net], "", at, (outward - base) % 360, power=True,
            value_at=(round(at[0] + math.cos(rad) * reach, 2), round(at[1] - math.sin(rad) * reach, 2)))

    def label(net: str, at: Point, outward: float, kind: str = "label", shape: str = "") -> None:
        turn = round(outward) % 360
        angle, justify = (0, "left") if turn == 0 else (180, "right") if turn == 180 else (turn, "left" if turn == 90 else "right")
        extra = f" (shape {shape})" if shape else ""
        body.append(f"\t({kind} {q(net)}{extra} (at {fmt(at[0])} {fmt(at[1])} {angle}) {_eff(1.27, justify + ('' if shape else ' bottom'))} "
                    f"(uuid {q(uid(project, kind, sheet_id, net, at))}))")

    # Where every pin is, before anything is drawn.
    for ref, p in s.parts.items():
        tree = symbol(p.sym, libs)[1]
        for n, (px, py, pa) in g.pins_of(tree).items():
            pin_at[f"{ref}.{n}"] = g.place(px, py, p.rot, p.at)
            outward_of[f"{ref}.{n}"] = (pa + 180 + p.rot) % 360
    for name, c in s.children.items():
        for n, (at, _d, right) in c.pins().items():
            pin_at[f"{name}.{n}"] = at
            outward_of[f"{name}.{n}"] = 0 if right else 180

    def where(p: Point | str) -> Point:
        return pin_at[p] if isinstance(p, str) else p

    wired: set[Point] = set()
    for w in s.wires:
        pts = [where(p) for p in w]
        wired |= set(pts)
        for a, b in zip(pts, pts[1:]):
            wire(a, b)
    for net, at in s.flags.items():
        if at not in wired:  # on a wire, the flag alone is enough
            (rail if net in s.rails else label)(net, at, 270 if net == "GND" else 90)
        counter["n"] += 1
        sym("power:PWR_FLAG", f"#FLG{counter['n']:03d}", "PWR_FLAG", "", at, 0 if net == "GND" else 180, power=True)

    for ref, p in s.parts.items():
        sym(p.sym, ref, p.value, p.fp, p.at, p.rot, text=p.text, dnp=p.dnp, bom=p.bom, fields=p.fields)
        done: set[Point] = set()
        for n in g.pins_of(trees[p.sym]):
            key = f"{ref}.{n}"
            at = pin_at[key]
            if at in wired or at in done:
                continue
            done.add(at)  # stacked pins share one stub
            net = p.nets.get(n, "NC")
            if net == "NC":
                body.append(f"\t(no_connect (at {fmt(at[0])} {fmt(at[1])}) (uuid {q(uid(project, 'nc', ref, n))}))")
                continue
            if net == "OPEN":  # not drawn yet: ERC says so
                continue
            out = outward_of[key]
            stub = p.stubs.get(n, p.stub)
            end = (round(at[0] + math.cos(math.radians(out)) * stub, 2), round(at[1] - math.sin(math.radians(out)) * stub, 2))
            wire(at, end)
            (rail if net in s.rails else label)(net, end, out)
    for net, (shape, at, *look) in s.ports.items():
        right = look == ["right"]
        end = (round(at[0] + (-5.08 if right else 5.08), 2), at[1])
        body.append(f"\t(hierarchical_label {q(net)} (shape {shape}) (at {fmt(at[0])} {fmt(at[1])} {0 if right else 180}) {_eff(1.27, 'left' if right else 'right')} "
                    f"(uuid {q(uid(project, 'port', sheet_id, net))}))")
        if at in wired:
            continue
        wire(at, end)
        (rail if net in s.rails else label)(net, end, (270 if net == "GND" else 90) if net in s.rails else 180 if right else 0)
    for net, at, turn in s.labels:
        if net in s.rails:
            rail(net, at, {"up": 90, "down": 270, "right": 0, "left": 180}[turn])
        else:
            label(net, at, {"up": 90, "down": 270, "right": 0, "left": 180}[turn])

    for i, (name, c) in enumerate(s.children.items()):
        x, y = c.at
        pins = []
        for n, (at, d, right) in c.pins().items():
            pins.append(f"\t\t(pin {q(n)} {d} (at {fmt(at[0])} {fmt(at[1])} {0 if right else 180}) (uuid {q(uid(project, 'sheetpin', name, n))}) "
                        f"{_eff(1.27, 'right' if right else 'left')})")
        body.append("\n".join([
            f"\t(sheet (at {fmt(x)} {fmt(y)}) (size {fmt(c.size[0])} {fmt(c.size[1])}) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no)",
            "\t\t(stroke (width 0.1524) (type solid)) (fill (color 0 0 0 0.0))", f"\t\t(uuid {q(uid(project, 'sheet', name))})",
            f"\t\t(property \"Sheetname\" {q(name)} (at {fmt(x)} {fmt(y - 0.7)} 0) {_eff(1.6, 'left bottom')})",
            f"\t\t(property \"Sheetfile\" {q(c.file)} (at {fmt(x)} {fmt(y + c.size[1] + 0.6)} 0) {_eff(1.27, 'left top')})",
            *pins, f"\t\t(instances (project {q(project)} (path {q(path)} (page {q(str(i + 2))}))))", "\t)"]))

    # No branches: KiCad 10.0.8's window drops the dots of three-way joints when it opens a sheet (its own
    # demos too), joins the straight wire and leaves the third end loose. Here a branch carries the net's label.
    for a, b in segments:
        ends += [a, b]
    for p in sorted(set(ends)):
        inside = any((min(a[0], b[0]) < p[0] < max(a[0], b[0]) and a[1] == b[1] == p[1]) or (min(a[1], b[1]) < p[1] < max(a[1], b[1]) and a[0] == b[0] == p[0])
                     for a, b in segments)
        assert ends.count(p) <= 2 and not inside, f"{s.title}: a three-way joint at {p}: use a label"
    for (x, y), text in s.notes:
        body.append(f"\t(text {q(text)} (exclude_from_sim no) (at {fmt(x)} {fmt(y)} 0) {_eff(1.524, 'left bottom')} (uuid {q(uid(project, 'note', sheet_id, text))}))")
    cache = "\n".join("\t\t" + b.replace("\n", "\n\t") for b in caches.values())
    return "\n".join([
        "(kicad_sch", "\t(version 20260306)", '\t(generator "firmlab-kit")', '\t(generator_version "10.0")', f"\t(uuid {q(sheet_id)})", f"\t(paper {q(s.paper)})",
        "\t(title_block", f"\t\t(title {q(s.title)})", '\t\t(date "2026-12-26")', f"\t\t(rev {q(rev)})", f"\t\t(company {q(company)})", "\t)",
        "\t(lib_symbols", cache, "\t)", *body, *(['\t(sheet_instances (path "/" (page "1")))'] if is_root else []), "\t(embedded_fonts no)", ")", ""])


# ---------------------------------------------------------------------------- netlist
@dataclasses.dataclass
class Comp:
    value: str
    fp: str
    path: str
    fields: dict[str, str]
    dnp: bool
    pads: dict[str, str]


def netlist(project: str, main: str, others: dict[str, str]) -> dict[str, Comp]:
    """What KiCad reads in the schematic: every part with its footprint, its path and the net of each pin."""
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        (d / f"{project}.kicad_sch").write_text(main)
        (d / f"{project}.kicad_pro").write_text(g.project_file(project))
        for name, text in others.items():
            (d / name).parent.mkdir(parents=True, exist_ok=True)
            (d / name).write_text(text)
        out = d / "n.net"
        subprocess.run(["kicad-cli", "sch", "export", "netlist", "--format", "kicadsexpr", "-o", str(out), str(d / f"{project}.kicad_sch")],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        tree = g.parse(out.read_text())

    def val(x):
        return x[1] if isinstance(x, tuple) else x

    def get(node, name):
        return next((n for n in node if isinstance(n, list) and n[0] == name), None)

    comps: dict[str, Comp] = {}
    for c in get(tree, "components")[1:]:
        ref = val(get(c, "ref")[1])
        sheet = val(get(get(c, "sheetpath"), "tstamps")[1])
        own = val(get(c, "tstamps")[1])
        fields = {val(get(f, "name")[1]): (val(f[2]) if len(f) > 2 else "") for f in (get(c, "fields") or [])[1:]}
        props = {val(get(p, "name")[1]) for p in c if isinstance(p, list) and p[0] == "property"}
        fp = get(c, "footprint")
        comps[ref] = Comp(val(get(c, "value")[1]), val(fp[1]) if fp else "", sheet + own, fields, "dnp" in props, {})
    for n in get(tree, "nets")[1:]:
        name = val(get(n, "name")[1])
        for node in n:
            if isinstance(node, list) and node[0] == "node":
                comps[val(get(node, "ref")[1])].pads[val(get(node, "pin")[1])] = name
    return comps


# ---------------------------------------------------------------------------- board
Place = tuple[float, float, float] | tuple[float, float, float, str]


class Design:
    """The board of a schematic. Coordinates in mm; points may be pads, "U1.5"."""

    def __init__(self, project: str, comps: dict[str, Comp], size: tuple[float, float, float, float], place: dict[str, Place], *,
                 layers: int = 2, track: float = 0.25, clearance: float = 0.2, via: tuple[float, float] = (0.6, 0.3), scratch: Path,
                 refs: dict[str, Point] | None = None, libs: dict[str, Path] | None = None, hide: Iterable[str] = (), outline: bool = True) -> None:
        self.project, self.box, self.w, self.clear, self.via_size = project, size, track, clearance, via
        self.b = b = pcbnew.NewBoard(str(scratch / f"{project}.kicad_pcb"))
        self.widths: dict[str, float] = {}
        ds = b.GetDesignSettings()
        b.SetCopperLayerCount(layers)
        self.layers = layers
        nc = ds.m_NetSettings.GetDefaultNetclass()
        nc.SetClearance(MM(clearance))
        nc.SetTrackWidth(MM(track))
        nc.SetViaDiameter(MM(via[0]))
        nc.SetViaDrill(MM(via[1]))
        self.nets: dict[str, pcbnew.NETINFO_ITEM] = {}
        self.fps: dict[str, pcbnew.FOOTPRINT] = {}
        missing = [r for r in comps if r not in place and comps[r].fp]
        assert not missing, f"no place for {missing}"
        for ref, c in comps.items():
            if not c.fp:
                continue
            lib, name = c.fp.split(":")
            folder = (libs or {}).get(lib) or g.FOOTPRINTS / f"{lib}.pretty"
            fp = pcbnew.FootprintLoad(str(folder), name)
            assert fp, c.fp
            fp.SetFPID(pcbnew.LIB_ID(lib, name))
            fp.SetReference(ref)
            fp.SetValue(c.value)
            for k, v in c.fields.items():
                if k not in ("Footprint", "Reference", "Value"):
                    f = fp.GetField(k) if fp.HasField(k) else None
                    if f is None:
                        f = pcbnew.PCB_FIELD(fp, pcbnew.FIELD_T_USER, k)
                        f.SetVisible(False)
                        f.SetLayer(pcbnew.F_Fab)
                        fp.Add(f)
                    f.SetText(v)
            fp.SetDNP(c.dnp)
            x, y, rot, *side = place[ref]
            fp.SetPosition(g.v(x, y))
            if side and side[0] == "B":
                fp.Flip(fp.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
            fp.SetOrientationDegrees(rot)
            fp.SetPath(pcbnew.KIID_PATH(c.path))
            for pad in fp.Pads():
                if pad.GetNumber() in c.pads:
                    pad.SetNet(self.net(c.pads[pad.GetNumber()]))
            if ref in hide:
                fp.Reference().SetVisible(False)
            if refs and ref in refs:
                fp.Reference().SetPosition(g.v(*refs[ref]))
                fp.Reference().SetTextAngleDegrees(0)
            b.Add(fp)
            self.fps[ref] = fp
        x0, y0, x1, y1 = size
        if outline:
            self.rect(size, pcbnew.Edge_Cuts, 0.1)
        self.zones: list[pcbnew.ZONE] = []

    # ---- nets and pads
    def net(self, full: str) -> pcbnew.NETINFO_ITEM:
        if full not in self.nets:
            self.nets[full] = pcbnew.NETINFO_ITEM(self.b, full)
            self.b.Add(self.nets[full])
        return self.nets[full]

    def full(self, short: str) -> str:
        """A net by its last name: "I2C_SDA" for "/Sensors/I2C_SDA"."""
        if short in self.nets:
            return short
        found = [n for n in self.nets if n.rsplit("/", 1)[-1] == short or n == RAILS.get(short)]
        assert len(found) == 1, (short, found, sorted(self.nets))
        return found[0]

    def pad(self, key: str) -> pcbnew.PAD:
        """"U1.5", or "J1.S1#2" for the third pad with that number."""
        ref, number = key.split(".", 1)
        number, _, which = number.partition("#")
        pads = [p for p in self.fps[ref].Pads() if p.GetNumber() == number]
        assert pads, key
        return pads[int(which or 0)]

    def at(self, p: Point | str) -> Point:
        if isinstance(p, tuple):
            return p
        c = self.pad(p).GetPosition()
        return (pcbnew.ToMM(c.x), pcbnew.ToMM(c.y))

    # ---- copper
    def track(self, points: list, net: str | None = None, w: float | None = None, layer: str = "F") -> None:
        """Straight pieces between points. "V" drops a via at the last point and changes side: ("V", "B")."""
        name = self.full(net) if net else next(self.pad(p).GetNetname() for p in points if isinstance(p, str))
        width = w or self.widths.get(name.rsplit("/", 1)[-1], self.w)
        last: Point | None = None
        for p in points:
            if isinstance(p, tuple) and p[0] == "V":
                assert last
                self.via(last, name)
                layer = p[1]
                continue
            here = self.at(p)
            if last and last != here:
                t = pcbnew.PCB_TRACK(self.b)
                t.SetStart(g.v(*last))
                t.SetEnd(g.v(*here))
                t.SetWidth(MM(width))
                t.SetLayer(LIB[layer])
                t.SetNet(self.net(name))
                self.b.Add(t)
            last = here

    def via(self, at: Point, net: str, size: tuple[float, float] | None = None) -> None:
        t = pcbnew.PCB_VIA(self.b)
        t.SetPosition(g.v(*at))
        d, h = size or self.via_size
        t.SetWidth(MM(d))
        t.SetDrill(MM(h))
        t.SetNet(self.net(self.full(net)))
        self.b.Add(t)

    def zone(self, net: str | None, layer: str, poly: list[Point] | None = None, *, clearance: float = 0.25, solid: bool = False, priority: int = 0,
             name: str = "", keepout: bool = False, inset: float = 0.5, minimum: float = 0.2, tracks_ok: bool = True) -> pcbnew.ZONE:
        """A filled zone, over the whole board when it has no outline of its own; or a rule area without copper."""
        x0, y0, x1, y1 = self.box
        poly = poly or [(x0 + inset, y0 + inset), (x1 - inset, y0 + inset), (x1 - inset, y1 - inset), (x0 + inset, y1 - inset)]
        z = pcbnew.ZONE(self.b)
        z.SetLayer(LIB[layer])
        if keepout:
            z.SetIsRuleArea(True)
            z.SetDoNotAllowZoneFills(True)
            z.SetDoNotAllowTracks(not tracks_ok)
            z.SetDoNotAllowVias(not tracks_ok)
            z.SetDoNotAllowPads(False)
            z.SetDoNotAllowFootprints(False)
        else:
            assert net
            z.SetNet(self.net(self.full(net)))
            z.SetLocalClearance(MM(clearance))
            z.SetMinThickness(MM(minimum))
            z.SetPadConnection(pcbnew.ZONE_CONNECTION_FULL if solid else pcbnew.ZONE_CONNECTION_THERMAL)
            z.SetThermalReliefGap(MM(0.3))
            z.SetThermalReliefSpokeWidth(MM(0.3))
            z.SetAssignedPriority(priority)
            z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
        if name:
            z.SetZoneName(name)
        o = z.Outline()
        o.NewOutline()
        for x, y in poly:
            o.Append(MM(x), MM(y))
        self.b.Add(z)
        self.zones.append(z)
        return z

    # ---- drawings
    def rect(self, box: tuple[float, float, float, float], layer: int, width: float = 0.12) -> None:
        r = pcbnew.PCB_SHAPE(self.b)
        r.SetShape(pcbnew.SHAPE_T_RECT)
        r.SetStart(g.v(box[0], box[1]))
        r.SetEnd(g.v(box[2], box[3]))
        r.SetLayer(layer)
        r.SetWidth(MM(width))
        self.b.Add(r)

    def text(self, text: str, at: Point, size: float = 1.0, angle: float = 0, layer: int = pcbnew.F_SilkS, left: bool = False) -> None:
        t = pcbnew.PCB_TEXT(self.b)
        t.SetText(text)
        t.SetPosition(g.v(*at))
        t.SetLayer(layer)
        t.SetTextSize(g.v(size, size))
        t.SetTextThickness(MM(size * 0.15))
        t.SetTextAngleDegrees(angle)
        if layer == pcbnew.B_SilkS:
            t.SetMirrored(True)
        if left:
            t.SetHorizJustify(pcbnew.GR_TEXT_H_ALIGN_LEFT)
        self.b.Add(t)

    # ---- the router: A* on a grid, for the nets a tutorial does not teach
    def route(self, only: Iterable[str] | None = None, skip: Iterable[str] = (), *, layers: str = "FB", grid: float = 0.15, via_cost: int = 90,
              avoid: Callable[[float, float, str], bool] | None = None) -> list[str]:
        """Joins the pads of each net. Returns the nets it could not finish."""
        skip_full = {self.full(s) for s in skip}
        by_net: dict[str, list[pcbnew.PAD]] = {}
        for fp in self.fps.values():
            for p in fp.Pads():
                if p.GetNetname() and p.IsOnCopperLayer():
                    by_net.setdefault(p.GetNetname(), []).append(p)
        wanted = [self.full(o) for o in only] if only else sorted(n for n, ps in by_net.items() if len(ps) > 1)
        wanted = [n for n in wanted if n not in skip_full and len(by_net.get(n, [])) > 1]

        def span(n: str) -> float:
            xs = [pcbnew.ToMM(p.GetPosition().x) for p in by_net[n]]
            ys = [pcbnew.ToMM(p.GetPosition().y) for p in by_net[n]]
            return max(xs) - min(xs) + max(ys) - min(ys)

        failed = []
        for n in (wanted if only else sorted(wanted, key=span)):
            if not _Router(self, n, by_net[n], layers, grid, via_cost, avoid).run():
                failed.append(n)
        return failed

    def drop(self, net: str, *, pads: Iterable[str] | None = None, reach: float = 2.4, w: float | None = None) -> list[str]:
        """A via beside each surface pad of a plane's net, joined with a short track. Returns the pads left without one."""
        name = self.full(net)
        keys = list(pads) if pads else [f"{r}.{p.GetNumber()}" for r, fp in self.fps.items() for p in fp.Pads()
                                        if p.GetNetname() == name and p.GetAttribute() == pcbnew.PAD_ATTRIB_SMD]
        left = []
        for key in dict.fromkeys(keys):
            p = self.pad(key)
            cx, cy = self.at(key)
            size = p.GetBoundingBox()
            hx, hy = pcbnew.ToMM(size.GetWidth()) / 2, pcbnew.ToMM(size.GetHeight()) / 2
            side = "B" if p.IsOnLayer(pcbnew.B_Cu) and not p.IsOnLayer(pcbnew.F_Cu) else "F"
            width = min(w or 0.4, 2 * min(hx, hy))
            r = self.via_size[0] / 2
            best = None
            for step in range(0, 9):
                for ux, uy in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                    d = r + 0.15 + step * 0.2
                    if d > reach:
                        continue
                    at = (round(cx + ux * (hx + d), 3), round(cy + uy * (hy + d), 3))
                    if self._free(at, r + self.clear, name) and self._free_line((cx, cy), at, width / 2 + self.clear, name, side):
                        best = at
                        break
                if best:
                    break
            if not best:
                left.append(key)
                continue
            self.track([(cx, cy), best], name, width, side)
            self.via(best, name)
        return left

    def stitch(self, net: str, near: Iterable[Point], reach: float = 2.0) -> int:
        """A via of a plane's net at each of these places, or as near as there is room. Returns how many found it."""
        name, done = self.full(net), 0
        r = self.via_size[0] / 2 + self.clear
        for x, y in near:
            around = [(x, y)] + [(x + d * math.cos(a * math.pi / 4), y + d * math.sin(a * math.pi / 4)) for d in (0.9, 1.2, 1.5, reach) for a in range(8)]
            at = next((p for p in around if self._free(p, r, name)), None)
            if at:
                self.via((round(at[0], 3), round(at[1], 3)), name)
                done += 1
        return done

    def _items(self) -> list:
        return [p for fp in self.fps.values() for p in fp.Pads()] + list(self.b.GetTracks())

    def _free(self, at: Point, radius: float, net: str) -> bool:
        x0, y0, x1, y1 = self.box
        if not (x0 + radius + 0.3 < at[0] < x1 - radius - 0.3 and y0 + radius + 0.3 < at[1] < y1 - radius - 0.3):
            return False
        c = pcbnew.SHAPE_CIRCLE(g.v(*at), MM(radius))
        for it in self._items():
            same = it.GetNetname() == net
            hole = it.HasHole() and it.GetEffectiveHoleShape().Collide(g.v(*at), MM(self.via_size[1] / 2 + 0.26))
            if hole or (same and it.GetClass() == "PAD" and it.GetEffectiveShape(LIB["F"] if it.IsOnLayer(pcbnew.F_Cu) else LIB["B"]).Collide(g.v(*at), MM(self.via_size[0] / 2))):
                return False
            if same:
                continue
            for lay in (pcbnew.F_Cu, pcbnew.B_Cu, pcbnew.In1_Cu, pcbnew.In2_Cu):
                if it.IsOnLayer(lay) and it.GetEffectiveShape(lay).Collide(c, 0):
                    return False
        return not any(z.GetIsRuleArea() and z.GetDoNotAllowVias() and z.Outline().Contains(g.v(*at)) for z in self._areas())

    def _areas(self) -> list:
        return list(self.b.Zones()) + [z for fp in self.fps.values() for z in fp.Zones()]

    def _free_line(self, a: Point, b: Point, radius: float, net: str, side: str) -> bool:
        s = pcbnew.SHAPE_SEGMENT(g.v(*a), g.v(*b), MM(2 * radius))
        return not any(it.GetNetname() != net and it.IsOnLayer(LIB[side]) and it.GetEffectiveShape(LIB[side]).Collide(s, 0) for it in self._items())

    def without(self, *nets: str) -> None:
        """Takes away the tracks and vias of these nets: an earlier step of the same routing."""
        names = {self.full(n) for n in nets}
        for t in list(self.b.GetTracks()):
            if t.GetNetname() in names:
                self.b.Delete(t)

    def done(self, fill: bool = True) -> pcbnew.BOARD:
        if fill:
            pcbnew.ZONE_FILLER(self.b).Fill(self.b.Zones())
        g.stable_uuids(self.b, self.project)
        return self.b


class _Router:
    DIRS = [(1, 0, 10), (1, 1, 14), (0, 1, 10), (-1, 1, 14), (-1, 0, 10), (-1, -1, 14), (0, -1, 10), (1, -1, 14)]

    def __init__(self, d: Design, net: str, pads: list, layers: str, grid: float, via_cost: int, avoid) -> None:
        self.d, self.net, self.pads, self.layers, self.grid, self.via_cost, self.avoid = d, net, pads, layers, grid, via_cost, avoid
        self.w = d.widths.get(net.rsplit("/", 1)[-1], d.w)
        self.x0, self.y0, self.x1, self.y1 = d.box
        self.nx = int((self.x1 - self.x0) / grid) + 1
        self.ny = int((self.y1 - self.y0) / grid) + 1
        self.block = {lay: self._map([lay], self.w / 2 + d.clear + 0.005) for lay in layers}
        self.vias = self._map(list("FB12")[: max(2, d.layers)], d.via_size[0] / 2 + d.clear + 0.005, holes=True)

    def _map(self, layers: list[str], grow: float, holes: bool = False) -> bytearray:
        m = bytearray(self.nx * self.ny)
        edge = int(math.ceil((0.5 + grow - self.d.clear) / self.grid))
        for y in range(self.ny):
            if y < edge or y >= self.ny - edge:
                m[y * self.nx:(y + 1) * self.nx] = b"\1" * self.nx
            else:
                for x in (*range(edge), *range(self.nx - edge, self.nx)):
                    m[y * self.nx + x] = 1
        for it in self.d._items():
            own = it.GetNetname() == self.net
            for lay in layers:
                if it.IsOnLayer(LIB[lay]) and not own:
                    s = pcbnew.SHAPE_POLY_SET()
                    it.TransformShapeToPolygon(s, LIB[lay], MM(grow), MM(0.01), pcbnew.ERROR_OUTSIDE)
                    self._fill(m, s)
            if holes and it.GetClass() == "PAD" and it.GetAttribute() == pcbnew.PAD_ATTRIB_SMD and min(it.GetSizeX(), it.GetSizeY()) < MM(1.6):
                # A via on a solder pad takes its solder away. A thermal pad is another matter: there it is wanted.
                s = pcbnew.SHAPE_POLY_SET()
                it.TransformShapeToPolygon(s, LIB["F" if it.IsOnLayer(LIB["F"]) else "B"], MM(self.d.via_size[0] / 2 + 0.05), MM(0.01), pcbnew.ERROR_OUTSIDE)
                self._fill(m, s)
            if it.HasHole() and (holes or not own):
                hole = max(it.GetDrillSizeX(), it.GetDrillSizeY()) if it.GetClass() == "PAD" else it.GetDrillValue()
                extra = (0.26 + self.d.via_size[1] / 2) if holes else grow + 0.05
                self._disc(m, it.GetPosition(), pcbnew.ToMM(hole) / 2 + extra)
        for z in self.d._areas():
            stops = z.GetIsRuleArea() and (z.GetDoNotAllowVias() if holes else z.GetDoNotAllowTracks())
            if stops and any(z.IsOnLayer(LIB[lay]) for lay in layers):
                self._fill(m, z.Outline())
        if self.avoid and not holes:
            for y in range(self.ny):
                for x in range(self.nx):
                    if self.avoid(self.x0 + x * self.grid, self.y0 + y * self.grid, layers[0]):
                        m[y * self.nx + x] = 1
        return m

    def _disc(self, m: bytearray, at, radius: float) -> None:
        cx, cy = pcbnew.ToMM(at.x) - self.x0, pcbnew.ToMM(at.y) - self.y0
        for y in range(max(0, math.ceil((cy - radius) / self.grid)), min(self.ny - 1, math.floor((cy + radius) / self.grid)) + 1):
            half = math.sqrt(max(0.0, radius**2 - (y * self.grid - cy) ** 2))
            a, b = max(0, math.ceil((cx - half) / self.grid)), min(self.nx - 1, math.floor((cx + half) / self.grid))
            if b >= a:
                m[y * self.nx + a:y * self.nx + b + 1] = b"\1" * (b - a + 1)

    def _fill(self, m: bytearray, s) -> None:
        for k in range(s.OutlineCount()):
            o = s.Outline(k)
            pts = [(pcbnew.ToMM(o.CPoint(i).x), pcbnew.ToMM(o.CPoint(i).y)) for i in range(o.PointCount())]
            lo = max(0, int((min(p[1] for p in pts) - self.y0) / self.grid))
            hi = min(self.ny - 1, int((max(p[1] for p in pts) - self.y0) / self.grid) + 1)
            for y in range(lo, hi + 1):
                yy = self.y0 + y * self.grid
                xs = sorted(a[0] + (yy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) for a, b in zip(pts, pts[1:] + pts[:1]) if (a[1] > yy) != (b[1] > yy))
                for a, b in zip(xs[::2], xs[1::2]):
                    x0 = max(0, math.ceil((a - self.x0) / self.grid))
                    x1 = min(self.nx - 1, math.floor((b - self.x0) / self.grid))
                    if x1 >= x0:
                        m[y * self.nx + x0:y * self.nx + x1 + 1] = b"\1" * (x1 - x0 + 1)

    def _cells(self, it) -> list[tuple[int, int, int]]:
        """Grid points on an item's own copper, per layer index."""
        out = []
        for li, lay in enumerate(self.layers):
            if not it.IsOnLayer(LIB[lay]):
                continue
            m = bytearray(self.nx * self.ny)
            s = pcbnew.SHAPE_POLY_SET()
            it.TransformShapeToPolygon(s, LIB[lay], MM(-min(self.w / 2, 0.1) if it.GetClass() == "PAD" else 0), MM(0.01), pcbnew.ERROR_INSIDE)
            self._fill(m, s)
            c = it.GetPosition()
            cx, cy = round((pcbnew.ToMM(c.x) - self.x0) / self.grid), round((pcbnew.ToMM(c.y) - self.y0) / self.grid)
            if 0 <= cx < self.nx and 0 <= cy < self.ny:
                m[cy * self.nx + cx] = 1
            at = m.find(1)
            while at >= 0:
                if not self.block[lay][at]:
                    out.append((li, at % self.nx, at // self.nx))
                at = m.find(1, at + 1)
        return out

    def run(self) -> bool:
        conn = self.d.b.GetConnectivity()
        self.d.b.BuildConnectivity()
        # Groups of pads already joined by copper drawn by hand.
        groups: list[list] = []
        seen: set[str] = set()
        for p in self.pads:
            if p.m_Uuid.AsString() in seen:
                continue
            joined, todo = [], [p]
            while todo:
                it = todo.pop()
                key = it.m_Uuid.AsString()
                if key in seen:
                    continue
                seen.add(key)
                joined.append(it)
                todo += [c for c in conn.GetConnectedItems(it) if c.GetClass() in ("PAD", "PCB_TRACK", "PCB_VIA") and c.GetNetname() == self.net]
            groups.append(joined)
        here = groups.pop(0)
        cells = [c for it in here for c in self._cells(it)]
        ok = True
        while groups:
            goals: dict[tuple[int, int, int], int] = {}
            for i, gr in enumerate(groups):
                for it in gr:
                    for c in self._cells(it):
                        goals[c] = i
            path = self._search(cells, goals)
            if not path:
                ok = False
                groups.pop(0)
                continue
            self._draw(path)
            cells += path
            cells += [c for it in groups.pop(goals[path[-1]]) for c in self._cells(it)]
        return ok

    def _search(self, starts, goals):
        if not goals or not starts:
            return None
        gx0, gx1 = min(c[1] for c in goals), max(c[1] for c in goals)
        gy0, gy1 = min(c[2] for c in goals), max(c[2] for c in goals)

        def h(x: int, y: int) -> int:
            dx, dy = max(gx0 - x, 0, x - gx1), max(gy0 - y, 0, y - gy1)
            return 10 * max(dx, dy) + 4 * min(dx, dy)

        best: dict[tuple[int, int, int], int] = {}
        came: dict[tuple[int, int, int], tuple | None] = {}
        heap = []
        for s in starts:
            best[s] = 0
            came[s] = None
            heap.append((h(s[1], s[2]), 0, s, -1))
        heapq.heapify(heap)
        nx = self.nx
        while heap:
            _f, cost, cur, came_dir = heapq.heappop(heap)
            if cost > best[cur]:
                continue
            if cur in goals:
                path = [cur]
                while came[path[-1]] is not None:
                    path.append(came[path[-1]])
                return path[::-1]
            li, x, y = cur
            m = self.block[self.layers[li]]
            for i, (dx, dy, c) in enumerate(self.DIRS):
                a, b = x + dx, y + dy
                if not (0 <= a < nx and 0 <= b < self.ny) or m[b * nx + a]:
                    continue
                turn = 0 if came_dir < 0 else min((i - came_dir) % 8, (came_dir - i) % 8)
                if turn > 2:
                    continue
                n = cost + c + (0, 4, 12)[turn]
                k = (li, a, b)
                if n < best.get(k, 1 << 60):
                    best[k] = n
                    came[k] = cur
                    heapq.heappush(heap, (n + h(a, b), n, k, i))
            if not self.vias[y * nx + x]:
                for lj in range(len(self.layers)):
                    k = (lj, x, y)
                    if lj != li and not self.block[self.layers[lj]][y * nx + x] and cost + self.via_cost < best.get(k, 1 << 60):
                        best[k] = cost + self.via_cost
                        came[k] = cur
                        heapq.heappush(heap, (cost + self.via_cost + h(x, y), cost + self.via_cost, k, -1))
        return None

    def _draw(self, path) -> None:
        def mm(c) -> Point:
            return (round(self.x0 + c[1] * self.grid, 4), round(self.y0 + c[2] * self.grid, 4))

        run = [path[0]]
        for a, b in zip(path, path[1:]):
            if a[0] != b[0]:
                self._line(run)
                self.d.via(mm(a), self.net)
                run = [b]
            else:
                run.append(b)
        self._line(run)
        # From the grid to the middle of the pad it starts from or reaches.
        for c in (path[0], path[-1]):
            for p in self.pads:
                lay = LIB[self.layers[c[0]]]
                at = mm(c)
                if p.IsOnLayer(lay) and p.HitTest(g.v(*at)):
                    middle = (pcbnew.ToMM(p.GetPosition().x), pcbnew.ToMM(p.GetPosition().y))
                    if math.dist(middle, at) < 2 * self.grid:
                        self.d.track([middle, at], self.net, self.w, self.layers[c[0]])
                    break

    def _line(self, cells) -> None:
        pts = []
        for c in cells:
            p = (round(self.x0 + c[1] * self.grid, 4), round(self.y0 + c[2] * self.grid, 4))
            if len(pts) >= 2 and abs((pts[-1][0] - pts[-2][0]) * (p[1] - pts[-1][1]) - (pts[-1][1] - pts[-2][1]) * (p[0] - pts[-1][0])) < 1e-9:
                pts[-1] = p
            else:
                pts.append(p)
        if len(pts) > 1:
            self.d.track(pts, self.net, self.w, self.layers[cells[0][0]])


# ---------------------------------------------------------------------------- stackup
#: The course's example of four layers: 1.6 mm, with the 0.18 mm and εr 4.0 of the handbook's 50 Ω exercise.
#: Illustrative: the real figures are the ones a fabricator signs.
FOUR_LAYERS = (("F.Cu", 0.035), ("prepreg", 0.18, 4.0), ("In1.Cu", 0.0175), ("core", 1.115, 4.4), ("In2.Cu", 0.0175), ("prepreg", 0.18, 4.0), ("B.Cu", 0.035))


def stackup(layers=FOUR_LAYERS, finish: str = "ENIG", controlled: bool = False) -> str:
    """The (stackup …) block of a board file, as Board Setup writes it."""
    rows = ['(layer "F.SilkS" (type "Top Silk Screen"))', '(layer "F.Paste" (type "Top Solder Paste"))', '(layer "F.Mask" (type "Top Solder Mask") (thickness 0.01))']
    n = 0
    for name, thick, *er in layers:
        if name.endswith(".Cu"):
            rows.append(f'(layer "{name}" (type "copper") (thickness {thick}))')
        else:
            n += 1
            rows.append(f'(layer "dielectric {n}" (type "{name}") (thickness {thick}) (material "FR4") (epsilon_r {er[0]}) (loss_tangent 0.02))')
    rows += ['(layer "B.Mask" (type "Bottom Solder Mask") (thickness 0.01))', '(layer "B.Paste" (type "Bottom Solder Paste"))', '(layer "B.SilkS" (type "Bottom Silk Screen"))',
             f'(copper_finish "{finish}")', f'(dielectric_constraints {"yes" if controlled else "no"})']
    return "\t\t(stackup\n" + "".join(f"\t\t\t{r}\n" for r in rows) + "\t\t)\n"
