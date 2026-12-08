#!/usr/bin/env python3
"""Writes the intermediate project states of the tutorials that have a video (KiCad 10).

    make kicad-ref      (runs it after generate.py)

Each state is a KiCad project under <tutorial>/steps/<NN-name>/, built with the reference
generator (../generate.py), so its symbols, footprints and routing are KiCad's own:

first-schematic/   the reference shield's schematic, part by part: the DevKitC headers, the LED
                   branch, the button, then the I2C connector with its pull-ups and decoupling.
drc-walkthrough/   the routed shield with its 0.2 mm clearance rule, then the same board with a
                   track 0.1 mm from its neighbour (the defect DRC must catch).
gerber-release/    the finished shield, from which the release is exported, and its 3D view
                   (render-3d.png): KiCad's ray tracer runs in parallel and its output varies by a
                   few pixels from run to run, so the render is kept as an input, not redone by
                   every video build.

`make tutorial-videos` renders these states; it never edits them.
"""
from __future__ import annotations

import os
import hashlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import generate  # noqa: E402  (the reference generator, one folder up)
import pcbnew  # noqa: E402

ALL_PARTS = dict(generate.PARTS)
SCHEMATIC_STAGES = {
    "01-headers": ["J1", "J3"],
    "02-led": ["J1", "J3", "R1", "D1"],
    "03-button": ["J1", "J3", "R1", "D1", "R2", "SW1"],
    "04-i2c": list(ALL_PARTS),
}


def write_state(tutorial: str, step: str, *, sch: str | None = None, board=None) -> None:
    out = HERE / tutorial / "steps" / step
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():  # the 3D view stays: render_3d redoes it only if the board changed
        if not old.name.startswith("render-3d."):
            old.unlink()
    (out / f"{step}.kicad_pro").write_text(generate.project_file(step))
    if sch is not None:
        (out / f"{step}.kicad_sch").write_text(sch)
    if board is not None:
        pcbnew.SaveBoard(str(out / f"{step}.kicad_pcb"), board)


def render_3d(pcb: Path, out: Path) -> None:
    """The board's 3D view, redone only when the board changed (render-3d.sha256 names the board it
    shows): the ray tracer differs by a few pixels on every run."""
    digest = hashlib.sha256(pcb.read_bytes()).hexdigest()
    stamp = out.with_suffix(".sha256")
    if out.exists() and stamp.exists() and stamp.read_text().strip() == digest:
        return
    subprocess.run(["kicad-cli", "pcb", "render", "--quality", "basic", "--background", "opaque", "-w", "1600", "-h", "900",
                    "--rotate", "-38,0,24", "--zoom", "0.9", "-o", str(out), str(pcb)],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    stamp.write_text(digest + "\n")


def main() -> None:
    os.chdir(HERE.parent)
    for step, refs in SCHEMATIC_STAGES.items():
        generate.PARTS.clear()
        generate.PARTS.update({r: ALL_PARTS[r] for r in refs})
        write_state("first-schematic", step, sch=generate.schematic(step))
    generate.PARTS.clear()
    generate.PARTS.update(ALL_PARTS)

    # pcbnew.NewBoard writes an empty file where generate.py would keep its project: build the
    # boards in a scratch folder so the reference project is never touched.
    reference = generate.HERE
    with tempfile.TemporaryDirectory() as scratch:
        generate.HERE = Path(scratch)

        def board(step: str, drc_error: bool):
            (Path(scratch) / step).mkdir(exist_ok=True)
            return generate.board(step, drc_error=drc_error)

        write_state("drc-walkthrough", "01-clean", board=board("01-clean", False))
        write_state("drc-walkthrough", "02-too-close", board=board("02-too-close", True))
        write_state("gerber-release", "01-release", sch=generate.schematic("01-release"), board=board("01-release", False))
    release = HERE / "gerber-release" / "steps" / "01-release"
    render_3d(release / "01-release.kicad_pcb", release / "render-3d.png")
    for prl in HERE.glob("*/steps/*/*.kicad_prl"):  # KiCad's local settings, written on open
        prl.unlink()
    generate.HERE = reference
    print("tutorial states:", ", ".join(sorted(str(p.relative_to(HERE)) for p in HERE.glob("*/steps/*"))))


if __name__ == "__main__":
    main()
