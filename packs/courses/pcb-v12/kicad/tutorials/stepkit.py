#!/usr/bin/env python3
"""The states of the visual tutorials: one KiCad project per step, checked and zipped.

A tutorial with pictures has two files next to its folder's video.json:

steps.json   what the reader sees at each step (texts in both languages, state, view, focus);
             validated by packages/pack-schema/src/tutorial-steps.ts.
states.py    STATES: name → function that returns a State built with the reference generator
             (../generate.py) or with this module's helpers.

build.py runs every state through KiCad 10's own ERC and DRC, compares the result with what
steps.json promises, and writes <tutorial>/views/: a ZIP of each state, ready to open in KiCad,
the pictures and index.json. Nothing here draws a board by hand.
"""
from __future__ import annotations

import dataclasses
import json
import subprocess
import sys
import zipfile
from collections.abc import Callable
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import generate  # noqa: E402  (the reference generator, one folder up)
import pcbnew  # noqa: E402


@dataclasses.dataclass
class NetClass:
    name: str
    track: float
    clearance: float = 0.2
    via: float = 0.6
    drill: float = 0.3
    #: The colour of its wires in the schematic, "rgb(200, 0, 0)".
    color: str = ""
    #: More of its entry in the project file: {"tuning_profile": …}.
    more: dict = dataclasses.field(default_factory=dict)


@dataclasses.dataclass
class State:
    """One KiCad project: its schematic, its board, and the rules saved with them."""

    sch: str | None = None
    board: pcbnew.BOARD | None = None
    #: Other sheets of the schematic, file name → text.
    sheets: dict[str, str] = dataclasses.field(default_factory=dict)
    minimum: dict[str, float] = dataclasses.field(default_factory=dict)
    classes: list[NetClass] = dataclasses.field(default_factory=list)
    #: net name or pattern → class name
    assign: dict[str, str] = dataclasses.field(default_factory=dict)
    #: the text of the custom rules file, without its version line
    rules: str = ""
    severities: dict[str, str] = dataclasses.field(default_factory=dict)
    #: extra files (project libraries, notes), path → content
    files: dict[str, str] = dataclasses.field(default_factory=dict)
    #: The physical stackup, as Board Setup writes it (kit.stackup).
    stackup: str = ""
    #: More of the project file, merged into it: {"net_settings": {…}}.
    project: dict = dataclasses.field(default_factory=dict)
    #: Writes more files once the project is on disk, given its folder and name: what KiCad exports from it.
    finish: Callable[[Path, str], None] | None = None


def project_json(name: str, s: State) -> str:
    base = json.loads(generate.project_file(name))
    base["board"]["design_settings"]["rules"].update(s.minimum)
    if s.severities:
        base["board"]["design_settings"]["rule_severities"] = s.severities
    settings = base["net_settings"]
    for c in s.classes:
        # The default class carries the lowest priority; the first named one wins over the next.
        settings["classes"].append({"name": c.name, "clearance": c.clearance, "track_width": c.track, "via_diameter": c.via,
                                    "via_drill": c.drill, "priority": len(settings["classes"]) - 1} | ({"schematic_color": c.color} if c.color else {}) | c.more)
    settings["netclass_patterns"] = [{"netclass": cls, "pattern": net} for net, cls in s.assign.items()]
    _merge(base, s.project)
    return json.dumps(base, indent=2) + "\n"


def _merge(base: dict, more: dict) -> None:
    for k, v in more.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _merge(base[k], v)
        else:
            base[k] = v


def write(folder: Path, name: str, s: State) -> list[Path]:
    """The project's files in <folder>/, named after the state."""
    folder.mkdir(parents=True, exist_ok=True)
    files = {f"{name}.kicad_pro": project_json(name, s), **s.files, **s.sheets}
    if s.sch is not None:
        files[f"{name}.kicad_sch"] = s.sch
    if s.rules:
        files[f"{name}.kicad_dru"] = "(version 1)\n\n" + s.rules.strip() + "\n"
    out = []
    for path, text in files.items():
        target = folder / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        out.append(target)
    if s.board is not None:
        # SaveBoard also writes a project of its own next to the board: keep ours.
        pcb = folder / f"{name}.kicad_pcb"
        pcbnew.SaveBoard(str(pcb), s.board, True)
        if s.stackup:
            text = pcb.read_text(encoding="utf-8")
            assert "\n\t(setup\n" in text and "(stackup" not in text
            pcb.write_text(text.replace("\n\t(setup\n", f"\n\t(setup\n{s.stackup}", 1), encoding="utf-8")
        (folder / f"{name}.kicad_pro").write_text(project_json(name, s), encoding="utf-8")
        out.append(pcb)
    if s.finish:
        s.finish(folder, name)
    return sorted(out)


def zip_state(target: Path, folder: Path, name: str, files: list[Path]) -> None:
    """The same files always give the same bytes: fixed date, sorted names."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in files:
            info = zipfile.ZipInfo(f"{name}/{f.relative_to(folder)}", (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, f.read_bytes())


def read_spec(folder: Path) -> dict:
    """What a folder shows: a tutorial's steps.json, or the pairs of find-the-fault/cases.json."""
    for name in ("steps.json", "cases.json"):
        if (folder / name).exists():
            return json.loads((folder / name).read_text(encoding="utf-8"))
    return {"states": {}}


def cli(*args: str) -> None:
    subprocess.run(["kicad-cli", *args], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def check(folder: Path, name: str) -> dict:
    """KiCad's own ERC and DRC on a written state: counts by type, and where each finding is."""
    report: dict = {}
    sch, pcb = folder / f"{name}.kicad_sch", folder / f"{name}.kicad_pcb"

    def tidy(items: list[dict]) -> list[dict]:
        rows = [{"type": v["type"], "severity": v["severity"], "text": v["description"],
                 "at": [[round(i["pos"]["x"], 3), round(i["pos"]["y"], 3)] for i in v["items"] if "pos" in i]} for v in items]
        for r in rows:
            r["at"].sort()
        return sorted(rows, key=lambda r: json.dumps(r, sort_keys=True))

    if sch.exists():
        out = folder / "erc.json"
        cli("sch", "erc", "--format", "json", "--severity-error", "--severity-warning", "-o", str(out), str(sch))
        report["erc"] = tidy([v for s in json.loads(out.read_text())["sheets"] for v in s["violations"]])
        out.unlink()
    if pcb.exists():
        out = folder / "drc.json"
        parity = ["--schematic-parity"] if sch.exists() else []
        cli("pcb", "drc", "--format", "json", "--severity-error", "--severity-warning", *parity, "-o", str(out), str(pcb))
        d = json.loads(out.read_text())
        report["drc"] = tidy(d["violations"] + d["schematic_parity"])
        # A board still being routed is not a wrong one: what is missing is counted apart.
        report["unrouted"] = tidy(d["unconnected_items"])
        out.unlink()
    for extra in folder.glob("*.kicad_prl"):
        extra.unlink()
    return report


def tracks_of(board: pcbnew.BOARD, net: str) -> list[pcbnew.PCB_TRACK]:
    return [t for t in board.GetTracks() if t.GetNetname() == net and t.GetClass() == "PCB_TRACK"]


def refill(board: pcbnew.BOARD) -> pcbnew.BOARD:
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    return board


def reference_board(name: str, scratch: Path, drc_error: bool = False) -> pcbnew.BOARD:
    """The reference shield's routed board, built in a scratch folder (NewBoard writes a file)."""
    home = generate.HERE
    generate.HERE = scratch
    try:
        (scratch / name).mkdir(parents=True, exist_ok=True)
        return generate.board(name, drc_error=drc_error)
    finally:
        generate.HERE = home
