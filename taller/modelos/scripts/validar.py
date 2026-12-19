"""R.3 step 7: checks a redesigned GLB against the one it came from (python3 -I, outside Blender).

  validar.py <placas/id.json> <original packed.glb> <original plain.glb> <new packed.glb> <new plain.glb> <out.json> [--liviana]

Both plain GLBs come from tools-node/desempacar.mjs (no compression, float data), so positions are
compared exactly. A board passes only if every check does:
  - the anchor:* nodes and their extras.lights are the same, each within 0.01 mm;
  - every name the explorer, the highlight and FirmLab's tests use exists, at the same place
    (lights targets, part:*, hole*, pin*, pad*, socket*, board-frame) within 0.01 mm;
  - the bounding box within 0.1 mm, and the frame (root extras: units, frame, width, height);
  - the budgets of estilo/guia.md: size ≤ 1.5× and ≤ 8 MB, textures ≤ 1024 px (2048 for the
    PCB bake), triangles ≤ 1.2× (a declared bevel may add more; it is reported).
"""

from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb import Glb  # noqa: E402

TOL_ANCHOR = 0.01
TOL_BOX = 0.1
# FirmLab Etapa 20.7: the light model (--liviana) is simplified hard, which rounds the outer corners
# of the tallest connectors by a fraction of a millimetre. Only the bounding box gets this
# tolerance; anchors and named parts keep 0.01 mm.
TOL_BOX_LITE = 1.0
KEPT = re.compile(r"^(anchor:|part:|hole:|holecentre:|pin:|pin1:|pad:|socket:|board-frame$)")


def image_size(data: bytes) -> tuple[int, int]:
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    i = 2
    while i < len(data):
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2 : i + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", data[i + 5 : i + 9])
            return w, h
        i += 2 + length
    return 0, 0


def images(glb: Glb) -> list[tuple[int, int]]:
    out = []
    for img in glb.gltf.get("images", []):
        view = glb.gltf["bufferViews"][img["bufferView"]]
        start = view.get("byteOffset", 0)
        out.append(image_size(glb.binary[start : start + view["byteLength"]]))
    return out


def main() -> int:
    lite = "--liviana" in sys.argv
    args = [a for a in sys.argv[1:] if a != "--liviana"]
    cfg_path, orig_packed, orig_plain, new_packed, new_plain, out = args[:6]
    tol_box = TOL_BOX_LITE if lite else TOL_BOX
    cfg = json.load(open(cfg_path))
    a, b = Glb.read(orig_plain), Glb.read(new_plain)
    checks = []

    def check(name: str, ok: bool, detail: str) -> None:
        checks.append({"check": name, "ok": bool(ok), "detail": detail})

    # Anchors and what they light.
    aa, ba = a.anchors(), b.anchors()
    missing = sorted(set(aa) - set(ba))
    moved = {k: max(abs(x - y) for x, y in zip(aa[k]["at"], ba[k]["at"])) for k in aa if k in ba}
    worst = max(moved.values(), default=0.0)
    lights = sorted(k for k in aa if k in ba and aa[k]["lights"] != ba[k]["lights"])
    check("anclas", not missing and worst <= TOL_ANCHOR, f"{len(aa)} anclas; faltan {missing or 'ninguna'}; mayor desplazamiento {worst:.4f} mm")
    check("anclas: extras.lights", not lights, f"distintos en {lights}" if lights else "iguales")

    # Names the platform uses, and where they are.
    used = {n for k in aa.values() for n in k["lights"]} | {n for n in a.named() if KEPT.match(n)}
    pos_a = {n.get("name"): a.position(i) for i, n in enumerate(a.nodes()) if n.get("name") in used and i in a.world}
    pos_b = {n.get("name"): b.position(i) for i, n in enumerate(b.nodes()) if n.get("name") in used and i in b.world}
    gone = sorted(used - set(pos_b))
    shift = max((max(abs(x - y) for x, y in zip(pos_a[n], pos_b[n])) for n in pos_a if n in pos_b), default=0.0)
    check("nombres usados", not gone, f"{len(used)} nombres; faltan {gone[:8] or 'ninguno'}")
    check("posiciones de los nodos con nombre", shift <= TOL_ANCHOR, f"mayor desplazamiento {shift:.4f} mm")

    # Box and frame.
    la, ha = a.bbox()
    lb, hb = b.bbox()
    dbox = max(max(abs(x - y) for x, y in zip(la, lb)), max(abs(x - y) for x, y in zip(ha, hb)))
    check("caja contenedora" + (" (liviana: tolerancia 1 mm)" if lite else ""), dbox <= tol_box, f"diferencia máxima {dbox:.3f} mm")
    keys = ("units", "frame", "width", "height")
    ea, eb = a.gltf.get("extras", {}), b.gltf.get("extras", {})
    frame_ok = all(ea.get(k) == eb.get(k) for k in keys)
    check("marco (unidades, origen, tamaño)", frame_ok, json.dumps({k: [ea.get(k), eb.get(k)] for k in keys}, ensure_ascii=False))
    check("copyright", a.gltf.get("asset", {}).get("copyright") == b.gltf.get("asset", {}).get("copyright"), str(b.gltf.get("asset", {}).get("copyright")))

    # Budgets.
    sa, sb = Path(orig_packed).stat().st_size, Path(new_packed).stat().st_size
    check("tamaño ≤ 1,5× y ≤ 8 MB", sb <= 1.5 * sa and sb <= 8 * 1024 * 1024, f"{sa / 1024:.0f} KB → {sb / 1024:.0f} KB ({sb / sa:.2f}×)")
    sizes = images(b)
    big = [s for s in sizes if max(s) > 1024]
    # Over 1024 px: only the PCB's own textures, each one declared: its baked occlusion (px > 1024)
    # and, for a drawn board, its silkscreen (presupuesto.texturas_grandes, with the reason).
    bake = cfg.get("horneado") or {}
    allowed_big = (len(bake.get("objetos", [])) if bake.get("px", 0) > 1024 else 0) + (cfg.get("presupuesto") or {}).get("texturas_grandes", 0)
    reason = (cfg.get("presupuesto") or {}).get("motivo", "")
    check(
        "texturas ≤ 1024 px (2048 solo las del PCB, declaradas)",
        all(max(s) <= 2048 for s in sizes) and len(big) <= allowed_big,
        f"{sizes}; grandes {len(big)} de {allowed_big} permitidas" + (f" ({reason})" if reason else ""),
    )
    ta, tb = a.triangles(), b.triangles()
    beveled = bool((cfg.get("geometria") or {}).get("bisel_mm"))
    check("triángulos ≤ 1,2×" + (" (con bisel declarado)" if beveled else ""), tb <= 1.2 * ta or beveled, f"{ta:,} → {tb:,} ({tb / ta:.2f}×)")

    result = {"board": cfg["id"], "ok": all(c["ok"] for c in checks), "checks": checks}
    Path(out).write_text(json.dumps(result, indent=1, ensure_ascii=False))
    for c in checks:
        print(("OK  " if c["ok"] else "FALLA ") + c["check"] + ": " + c["detail"])
    print("VALIDACION", cfg["id"], "OK" if result["ok"] else "FALLA")
    # A failure is the exit code too, so a script cannot copy a model that did not pass.
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
