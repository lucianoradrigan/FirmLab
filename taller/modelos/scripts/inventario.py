"""R.1: inventory of the board models in vendor/firmlab, written to INVENTARIO.md and trabajo/inventario.json.

python3 -I scripts/inventario.py   (after tools-node/desempacar.mjs wrote trabajo/plano/<id>.glb)
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from glb import Glb  # noqa: E402

BOARDS = ROOT / "vendor/firmlab/packs/boards"
LICENCES = {
    "raspberry-pi-5": "CAD oficial © 2026 Raspberry Pi Ltd, MIT (models/LICENSE-board-cad.txt); respaldo: modelo del curso",
    "raspberry-pi-zero-2w": "Modelo del curso (tools/board3d/rpi.py)",
    "arduino-uno-r3": "Modelo del curso (tools/board3d/uno.py), CC-BY-4.0",
    "im-v2": "Derivado del diseño, © InertialMetrics, publicado con su autorización; todos los derechos reservados",
    "esp32-s3-devkitc1": "Dibujo en código del curso (esp32-scene.ts)",
    "nucleo-g474re": "Dibujo en código del curso (nucleo-scene.ts)",
}


def model_of(board: dict) -> dict:
    if "model" in board:  # a kit
        m = board["model"]
        return {"kind": "glb", "src": m["file"], "frame": m.get("frame", "fit"), "fallback": None}
    m = board.get("model3d", {})
    if "procedural" in m:
        return {"kind": "code", "src": f"{m['procedural']} (scene .ts)", "frame": "—", "fallback": None}
    return {"kind": "glb", "src": m["src"], "frame": m.get("frame", "fit"), "fallback": m.get("fallback")}


def main() -> None:
    rows = {}
    for folder in sorted(p for p in BOARDS.iterdir() if p.is_dir() and not p.name.startswith("_")):
        board = json.loads((folder / "board.json").read_text())
        model = model_of(board)
        row = {"id": folder.name, "model": model, "license": LICENCES.get(folder.name, "?")}
        if model["kind"] == "glb":
            packed = folder / model["src"]
            plain = Glb.read(ROOT / "trabajo/plano" / f"{folder.name}.glb")
            s = plain.summary()
            raw = json.loads(packed.read_bytes()[20 : 20 + int.from_bytes(packed.read_bytes()[12:16], "little")])
            anchors = plain.anchors()
            lit = sorted({n for a in anchors.values() for n in a["lights"]})
            row.update(
                bytes=packed.stat().st_size,
                sha256_16=hashlib.sha256(packed.read_bytes()).hexdigest()[:16],
                packed_extensions=sorted(raw.get("extensionsUsed", [])),
                triangles=s["triangles"],
                materials=s["materials"],
                textures=s["textures"],
                nodes=s["nodes"],
                size_mm=s["size_mm"],
                extras=s["extras"],
                anchors={k: v for k, v in anchors.items()},
                lit_names=lit,
                part_nodes=sorted(n for n in plain.named() if n.startswith("part:")),
            )
        else:
            row["parts"] = [(p["id"], p.get("anchor")) for p in board.get("parts", [])]
        rows[folder.name] = row
    (ROOT / "trabajo").mkdir(exist_ok=True)
    (ROOT / "trabajo/inventario.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False))

    out = [
        "# Inventario de los modelos 3D (R.1)",
        "",
        f"Clon de FirmLab en `main` ({(ROOT / 'trabajo/vendor-commit.txt').read_text().strip() if (ROOT / 'trabajo/vendor-commit.txt').exists() else 'ee8521f'}). "
        "Generado por `scripts/inventario.py`; los triángulos se cuentan sobre el GLB desempacado (`tools-node/desempacar.mjs`).",
        "",
        "| Placa | Modelo | Marco | Respaldo | Tamaño | Triángulos | Materiales | Texturas | Anclas | Compresión |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in rows.values():
        m = r["model"]
        if m["kind"] == "glb":
            out.append(
                f"| {r['id']} | `{m['src']}` | {m['frame']} | {m['fallback'] or '—'} | {r['bytes'] / 1024:,.0f} KB | {r['triangles']:,} | {r['materials']} | {r['textures']} | {len(r['anchors'])} | {', '.join(r['packed_extensions']) or 'ninguna'} |"
            )
        else:
            out.append(f"| {r['id']} | dibujo en código: `{m['src']}` | — | — | — | — | — | — | {len(r['parts'])} (`parts[].anchor`) | — |")
    out += ["", "## Licencias", ""]
    out += [f"- **{r['id']}:** {r['license']}" for r in rows.values()]
    for r in rows.values():
        out += ["", f"## {r['id']}", ""]
        if r["model"]["kind"] != "glb":
            out.append("Dibujado en código. Partes y anclas (mm) de `board.json`:")
            out += [f"- `{pid}`: {at}" for pid, at in r["parts"]]
            continue
        out.append(f"- SHA-256 (16): `{r['sha256_16']}`; caja: {r['size_mm']} mm; nodos: {r['nodes']}; extras: `{json.dumps(r['extras'], ensure_ascii=False)}`")
        out.append(f"- Nodos `part:*` ({len(r['part_nodes'])}): " + (", ".join(f"`{n}`" for n in r["part_nodes"]) or "ninguno (la IM-V2 nombra sus componentes `<huella>:<referencia>`)"))
        out.append("- Anclas y lo que encienden (`extras.lights`), que el explorador y el resaltado usan:")
        for k, a in r["anchors"].items():
            at = ", ".join(f"{v:.2f}" for v in a["at"])
            out.append(f"  - `{k}` en ({at}) → " + ", ".join(f"`{n}`" for n in a["lights"]))
    (ROOT / "INVENTARIO.md").write_text("\n".join(out) + "\n")
    print("INVENTARIO.md:", len(rows), "boards")


if __name__ == "__main__":
    main()
