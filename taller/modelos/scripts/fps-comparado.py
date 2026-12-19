"""Mean FPS per condition over the rounds in trabajo/fps/<round>-<condition>/fps.json
→ entregas/capturas/fps-comparado.json (python3 -I scripts/fps-comparado.py)."""

import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
runs: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
for f in sorted((ROOT / "trabajo" / "fps").glob("*-*/fps.json")):
    condition = f.parent.name.split("-", 1)[1]
    for board, fps in json.loads(f.read_text()).items():
        runs[condition][board].append(fps)
out = {c: {b: round(sum(v) / len(v), 1) for b, v in boards.items()} for c, boards in runs.items()}
out["nota"] = "SwiftShader (software), 2 CPU, light theme, isometric view, the board turning 6 s; mean of the rounds, the three conditions back to back."
out["rondas"] = {c: {b: v for b, v in boards.items()} for c, boards in runs.items()}
(ROOT / "entregas" / "capturas" / "fps-comparado.json").write_text(json.dumps(out, indent=1))
for c in ("antes", "despues", "luz"):
    print(c, out.get(c))
