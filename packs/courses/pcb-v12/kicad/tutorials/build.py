#!/usr/bin/env python3
"""Builds a visual tutorial from its states.py and steps.json (see stepkit.py).

    python3 build.py states  <tutorial>     the states, checked by KiCad, in .cache/tutorial-states
    python3 build.py views   <tutorial>     ZIPs, pictures and index.json, in <tutorial>/views

Between the two, gui/run.sh <tutorial> takes the pictures of KiCad's own windows.
"""
from __future__ import annotations

import importlib.util
import json
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import stepkit  # noqa: E402

CACHE = HERE.parents[4] / ".cache"


def load(tutorial: str):
    spec = importlib.util.spec_from_file_location("states", HERE / tutorial / "states.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.STATES


def states(tutorial: str) -> bool:
    out = CACHE / "tutorial-states" / tutorial
    shutil.rmtree(out, ignore_errors=True)
    expected = json.loads((HERE / tutorial / "steps.json").read_text())["states"] if (HERE / tutorial / "steps.json").exists() else {}
    ok = True
    reports = {}
    for name, make in load(tutorial).items():
        with tempfile.TemporaryDirectory() as scratch:
            stepkit.write(out / name, name, make(name, Path(scratch)))
        report = stepkit.check(out / name, name)
        reports[name] = report
        found = {kind: sorted(v["type"] for v in report.get(kind, [])) for kind in ("erc", "drc") if kind in report}
        want = {kind: sorted(expected.get(name, {}).get(kind, [])) for kind in found}
        if "unrouted" in report:
            found["unrouted"], want["unrouted"] = len(report["unrouted"]), expected.get(name, {}).get("unrouted", 0)
        good = found == want
        ok &= good
        print(f"{name}: " + ", ".join(f"{k.upper()} {v if isinstance(v, int) else len(v)}" for k, v in found.items()) + ("" if good else f"  UNEXPECTED: want {want}"))
        if not good:
            for kind in found:
                for v in report[kind][: 12 if len(report[kind]) <= 12 or kind != 'unrouted' else 0]:
                    print("   ", kind, v["severity"], v["type"], v["text"][:140], v["at"])
    (out / "reports.json").write_text(json.dumps(reports, indent=1))
    return ok


if __name__ == "__main__":
    command, name = sys.argv[1:3]
    if command == "states":
        sys.exit(0 if states(name) else 1)
    import views

    views.build(name)
