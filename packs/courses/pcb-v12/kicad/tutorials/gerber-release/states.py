"""The states of «verified Gerber, drill and assembly release»: Telemetry_Node (../node.py) and the folder its factory gets."""
import hashlib
import re
from pathlib import Path

import kit
import node
import pcbnew
from stepkit import State, check, cli

NOTES = """FABRICATION NOTES - Telemetry_Node Rev A
1. Copper layers: 4, in this order: F.Cu, In1.Cu, In2.Cu, B.Cu
2. Finished thickness 1.6 mm, tolerance 10 %
3. Copper: 35 um outside, 17.5 um inside
4. ENIG finish, green mask, white legend
5. No controlled impedance"""
LAYERS = "F.Cu,In1.Cu,In2.Cu,B.Cu,F.Mask,B.Mask,F.Paste,F.Silkscreen,B.Silkscreen,Edge.Cuts"
DATE = "2026-12-26T12:00:00+00:00"


def release(folder: Path, name: str, title: str = "Telemetry_Node") -> None:
    """release/RevA, by kicad-cli with the settings the steps teach. The dates are fixed: the same board gives the same files."""
    pcb, sch, out = folder / f"{name}.kicad_pcb", folder / f"{name}.kicad_sch", folder / "release" / "RevA"
    for sub in ("gerber", "assembly", "reports"):
        (out / sub).mkdir(parents=True)
    cli("pcb", "export", "gerbers", "-l", LAYERS, "--no-protel-ext", "--subtract-soldermask", "-o", f"{out}/gerber", str(pcb))
    cli("pcb", "export", "drill", "--format", "excellon", "--excellon-separate-th", "-o", f"{out}/gerber/", str(pcb))
    cli("pcb", "export", "pos", "--format", "csv", "--units", "mm", "--smd-only", "-o", f"{out}/assembly/{name}-pos.csv", str(pcb))
    cli("sch", "export", "bom", "--fields", "Reference,Value,Footprint,${QUANTITY},MPN,${DNP}", "--labels", "Reference,Value,Footprint,Qty,MPN,DNP",
        "--group-by", "Value,Footprint,MPN", "-o", f"{out}/{name}-bom.csv", str(sch))
    report = check(folder, name)
    (out / "reports" / "checks.txt").write_text("".join(f"{k}: {len(v)}\n" for k, v in report.items()))
    (out / "NOTES.txt").write_text(NOTES.replace("Telemetry_Node", title) + "\n")
    for f in sorted(out.rglob("*")):
        if f.suffix in (".gbr", ".drl", ".gbrjob"):
            text = re.sub(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:[+-]\d\d:?\d\d|Z)?", DATE, f.read_text())
            f.write_text(re.sub(r"(date|DATE) \d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d", rf"\1 {DATE[:10]} 12:00:00", text))
    files = [f for f in sorted(out.rglob("*")) if f.is_file()]
    (out / "MANIFEST.txt").write_text(f"{title} Rev A\n" + "".join(
        f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.stat().st_size:>7}  {f.relative_to(out)}\n" for f in files))


def _state(name, scratch, *, fill=True, out=False):
    main, others, parts = node.comps(name, rev="A", mpn=True)
    d = node.board(name, scratch, parts)
    node.route(d)
    node.stitch(d)
    node.planes(d)
    for i, line in enumerate(NOTES.split("\n")):
        d.text(line, (100, 149 + 2.2 * i), 1.2, layer=pcbnew.Cmts_User, left=True)
    block = d.b.GetTitleBlock()
    block.SetTitle("Telemetry_Node")
    block.SetRevision("A")
    d.b.SetTitleBlock(block)
    d.text("Rev A", (139.5, 142.6), 1.0)
    return State(sch=main, sheets=others, board=d.done(fill), minimum=node.MINIMUM, stackup=kit.stackup(), finish=release if out else None)


STATES = {
    "g0-unfilled": lambda n, s: _state(n, s, fill=False),
    "g1-checked": _state,
    "g2-release": lambda n, s: _state(n, s, out=True),
}
