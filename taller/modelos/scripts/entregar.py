"""FirmLab Etapa 28A: delivers validated parts (python3 -I).

  entregar.py <name>…   (names as in trabajo/piezas/: led, led-green, resistor-10k…)

Copies trabajo/piezas/<name>.glb and .png to entregas/piezas/ and updates entregas/piezas/manifest.json.
A part whose validation failed (or is missing) is refused: nothing of it is copied.
"""
import hashlib
import json
import shutil
import sys
from datetime import date
from pathlib import Path

repo = Path(__file__).resolve().parent.parent
work, out = repo / "trabajo" / "piezas", repo / "entregas" / "piezas"
out.mkdir(parents=True, exist_ok=True)
manifest_path = out / "manifest.json"
manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {"piezas": {}}
failed = []
for name in sys.argv[1:]:
    rep_path = work / f"{name}.validacion.json"
    if not rep_path.exists() or not json.loads(rep_path.read_text())["ok"]:
        failed.append(name)
        continue
    rep = json.loads(rep_path.read_text())
    sheet = json.loads((work / f"{name}.raw.glb.ficha.json").read_text())
    extras = json.loads((work / f"{name}.raw.glb.extras.json").read_text())
    shutil.copy2(work / f"{name}.glb", out / f"{name}.glb")
    shutil.copy2(work / f"{name}.png", out / f"{name}.png")
    root = extras["nodos"].get(name, {})
    manifest["piezas"][name] = {
        "id": name,
        "variante_de": json.loads((repo / "piezas" / f"{name}.json").read_text())["id"] if (repo / "piezas" / f"{name}.json").exists() else next(p.stem for p in (repo / "piezas").glob("*.json") if name.startswith(p.stem + "-")),
        "modulo": sheet.get("modulo"),
        "variante": root.get("variante"),
        "nombre": sheet["nombre"],
        "version": sheet["version"],
        "archivo": f"{name}.glb",
        "imagen": f"{name}.png",
        "bytes": (out / f"{name}.glb").stat().st_size,
        "sha256": hashlib.sha256((out / f"{name}.glb").read_bytes()).hexdigest(),
        "tamano_mm": rep["tamano_mm"],
        "triangulos": rep["triangulos"],
        "texturas": rep["texturas"],
        "licencia": "MIT",
        "fuentes": sheet.get("fuentes", []),
        "estado": sheet.get("estado"),
        "por_verificar": sheet.get("por_verificar", []),
        "pin": rep["pin"],
        "emit": rep["emit"],
        "anim": rep["anim"],
        "screen": rep["screen"],
        "protoboard": bool(sheet.get("protoboard")),
        "nota_netlist": sheet.get("nota_netlist"),
    }
manifest["contrato"] = "FirmLab Etapa 28A/28B §2: glTF 2.0 binario, metros, Y arriba, frente +Z; origen en el centro de la base; nodos pin:/emit:/anim:/screen:; la rejilla de la protoboard en los extras del nodo raíz."
manifest["licencia"] = "MIT (modelos propios de FirmLab contributors, hechos en Blender con scripts del taller)"
manifest["actualizado"] = date.today().isoformat()
manifest["piezas"] = dict(sorted(manifest["piezas"].items()))
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
print(f"entregadas: {len(sys.argv) - 1 - len(failed)}; rechazadas: {failed}")
sys.exit(1 if failed else 0)
