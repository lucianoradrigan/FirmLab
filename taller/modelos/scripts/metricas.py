"""R.3 step 8: entregas/<id>/metricas.json: size, triangles, materials and textures before and after,
the classification and the validation (python3 -I). FPS are added by scripts/galeria.py from the captures.
  metricas.py <id> <orig packed> <orig plain> <new packed> <new plain> <report.json> <validacion.json> <out.json>
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb import Glb  # noqa: E402


def side(packed: str, plain: str) -> dict:
    s = Glb.read(plain).summary()
    return {"bytes": Path(packed).stat().st_size, "triangles": s["triangles"], "materials": s["materials"], "textures": s["textures"], "size_mm": s["size_mm"]}


bid, op, opl, np_, npl, rep, val, out = sys.argv[1:9]
report = json.load(open(rep))
data = {
    "board": bid,
    "before": side(op, opl),
    "after": side(np_, npl),
    "classified_triangles": report["classified"],
    "unclassified": report["unclassified"],
    "baked": report["baked"],
    "beveled": report["beveled"],
    "timings": report["timings"],
    "validation": json.load(open(val)),
}
existing = json.loads(Path(out).read_text()) if Path(out).exists() else {}
if "fps" in existing:
    data["fps"] = existing["fps"]
Path(out).write_text(json.dumps(data, indent=1, ensure_ascii=False))
print("metricas", bid, data["before"]["bytes"], "→", data["after"]["bytes"])
