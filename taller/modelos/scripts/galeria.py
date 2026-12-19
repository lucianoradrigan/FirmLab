"""R.8: the review gallery, entregas/revision.html (python3 -I scripts/galeria.py).

A static page with no network: it opens with a double click. Per board: before and after side by
side (4 views × 2 themes), the 2×2 light grid of R.7, size, triangles and FPS, the validation, and an
"apruebo / cambiar" choice with a note, printable or exported to a .md (a Blob download, offline).
Also writes entregas/<id>/antes-despues.png (the isometric view, light theme).
"""

from __future__ import annotations

import html
import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "entregas"
CAP = OUT / "capturas"
BOARDS = [
    ("im-v2", "IM‑V2"),
    ("arduino-uno-r3", "Arduino Uno R3"),
    ("raspberry-pi-zero-2w", "Raspberry Pi Zero 2 W"),
    ("raspberry-pi-5", "Raspberry Pi 5"),
    ("esp32-s3-devkitc1", "ESP32‑S3 DevKitC‑1"),
    ("nucleo-g474re", "NUCLEO‑G474RE"),
]
VIEWS = [("iso", "Isométrica"), ("frontal", "Frontal"), ("chip", "Chip principal"), ("abajo", "Desde abajo")]
THEMES = [("light", "claro"), ("dark", "oscuro")]


def kb(n: int) -> str:
    return f"{n / 1024:,.0f} KB".replace(",", ".")


def pair_png(bid: str) -> None:
    a, b = CAP / "antes" / f"{bid}-iso-light.jpg", CAP / "despues" / f"{bid}-iso-light.jpg"
    if not (a.exists() and b.exists()):
        return
    ia, ib = Image.open(a), Image.open(b)
    w = Image.new("RGB", (ia.width + ib.width, ia.height + 28), "white")
    w.paste(ia, (0, 28))
    w.paste(ib, (ia.width, 28))
    d = ImageDraw.Draw(w)
    d.text((10, 8), "Antes", fill="black")
    d.text((ia.width + 10, 8), "Después", fill="black")
    (OUT / bid).mkdir(exist_ok=True)
    w.save(OUT / bid / "antes-despues.png", optimize=True)


def grid_jpg(bid: str) -> str | None:
    """R.7's 2×2: model before/after × light current/proposed (isometric, light theme)."""
    cells = [
        (CAP / "antes" / f"{bid}-iso-light.jpg", "Modelo actual · luz actual"),
        (CAP / "despues" / f"{bid}-iso-light.jpg", "Modelo nuevo · luz actual"),
        (CAP / "luz" / "antes" / f"{bid}-iso-light.jpg", "Modelo actual · luz propuesta"),
        (CAP / "luz" / "despues" / f"{bid}-iso-light.jpg", "Modelo nuevo · luz propuesta"),
    ]
    if not all(p.exists() for p, _ in cells):
        return None
    ims = [Image.open(p) for p, _ in cells]
    cw, ch = ims[0].width, ims[0].height
    g = Image.new("RGB", (cw * 2, (ch + 24) * 2), "white")
    d = ImageDraw.Draw(g)
    for i, (im, (_, label)) in enumerate(zip(ims, cells)):
        x, y = (i % 2) * cw, (i // 2) * (ch + 24)
        g.paste(im, (x, y + 24))
        d.text((x + 8, y + 6), label, fill="black")
    out = CAP / "luz" / f"{bid}-2x2.jpg"
    g.save(out, quality=85)
    return out.relative_to(OUT).as_posix()


def board_section(bid: str, title: str, fps_before: dict, fps_after: dict, fps_light: dict) -> str:
    m_path = OUT / bid / "metricas.json"
    m = json.loads(m_path.read_text()) if m_path.exists() else None
    pair_png(bid)
    grid = grid_jpg(bid)
    delivered = (OUT / bid / "board.glb").exists()
    rows = []
    for view, vname in VIEWS:
        for theme, tname in THEMES:
            a = f"capturas/antes/{bid}-{view}-{theme}.jpg"
            b = f"capturas/despues/{bid}-{view}-{theme}.jpg"
            rows.append(
                f'<figure class="pair {theme}"><figcaption>{vname} · tema {tname} · antes ← → después</figcaption>'
                f'<div><img loading="lazy" src="{a}" alt="Antes: {html.escape(title)}, {vname}, tema {tname}">'
                f'<img loading="lazy" src="{b}" alt="Después: {html.escape(title)}, {vname}, tema {tname}"></div></figure>'
            )
    metrics = ""
    checks = ""
    if m:
        bf, af = m["before"], m["after"]
        fa, fb, fl = fps_before.get(bid), fps_after.get(bid), fps_light.get(bid)
        metrics = (
            "<table><thead><tr><th></th><th>Antes</th><th>Después</th></tr></thead><tbody>"
            f"<tr><th>Tamaño del GLB</th><td>{kb(bf['bytes'])}</td><td>{kb(af['bytes'])} ({af['bytes'] / bf['bytes']:.2f}×)</td></tr>"
            f"<tr><th>Triángulos</th><td>{bf['triangles']:,}</td><td>{af['triangles']:,}</td></tr>".replace(",", ".")
            + f"<tr><th>Materiales</th><td>{bf['materials']}</td><td>{af['materials']}</td></tr>"
            f"<tr><th>Texturas</th><td>{bf['textures']}</td><td>{af['textures']}</td></tr>"
            f"<tr><th>FPS (SwiftShader, 2 CPU)</th><td>{fa if fa is not None else '—'}</td><td>{fb if fb is not None else '—'}"
            + (f" · con la luz propuesta: {fl}" if fl is not None else "")
            + "</td></tr></tbody></table>"
        )
        v = m["validation"]
        checks = "<ul class='checks'>" + "".join(
            f"<li class='{'ok' if c['ok'] else 'bad'}'><b>{'✔' if c['ok'] else '✘'} {html.escape(c['check'])}</b> {html.escape(c['detail'])}</li>" for c in v["checks"]
        ) + "</ul>"
    state = "Entregada y validada" if delivered else "No entregada"
    notes = OUT / bid / "NOTAS.md"
    notes_html = f"<details><summary>Notas de la placa</summary><pre>{html.escape(notes.read_text())}</pre></details>" if notes.exists() else ""
    grid_html = f'<figure class="grid"><figcaption>Iluminación (R.7): modelo × luz</figcaption><img loading="lazy" src="{grid}" alt="Grilla 2×2 de {html.escape(title)}"></figure>' if grid else ""
    return f"""
<section class="board" id="{bid}" data-board="{bid}" data-title="{html.escape(title)}">
  <h2>{html.escape(title)} <span class="state {'ok' if delivered else 'bad'}">{state}</span></h2>
  <div class="facts">{metrics}{checks}</div>
  {notes_html}
  <div class="pairs">{''.join(rows)}</div>
  {grid_html}
  <fieldset class="verdict"><legend>Decisión del dueño</legend>
    <label><input type="radio" name="v-{bid}" value="apruebo"> Apruebo</label>
    <label><input type="radio" name="v-{bid}" value="cambiar"> Cambiar</label>
    <label class="note">Nota <textarea name="n-{bid}" rows="2"></textarea></label>
  </fieldset>
</section>"""


def main() -> None:
    def load(p: Path) -> dict:
        return json.loads(p.read_text()) if p.exists() else {}

    # Comparable FPS: the three conditions measured back to back in one session, mean of the rounds
    # (scripts/fps-comparado.py). The capture runs' own numbers are a fallback: taken at different
    # times on a shared CPU, they are not comparable with each other.
    cmp = load(CAP / "fps-comparado.json")
    fps_before = cmp.get("antes") or load(CAP / "antes" / "fps.json")
    fps_after = cmp.get("despues") or load(CAP / "despues" / "fps.json")
    fps_light = cmp.get("luz") or load(CAP / "luz" / "despues" / "fps.json")
    for bid, _ in BOARDS:
        mp = OUT / bid / "metricas.json"
        if mp.exists():
            m = json.loads(mp.read_text())
            m["fps"] = {"antes": fps_before.get(bid), "despues": fps_after.get(bid), "despues_luz_propuesta": fps_light.get(bid)}
            mp.write_text(json.dumps(m, indent=1, ensure_ascii=False))
    sections = "".join(board_section(b, t, fps_before, fps_after, fps_light) for b, t in BOARDS)
    toc = "".join(f'<li><a href="#{b}">{html.escape(t)}</a></li>' for b, t in BOARDS)
    page = f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revisión de los modelos 3D · Fase 1</title>
<style>
:root {{ color-scheme: light dark; --ink:#1b1d21; --muted:#5d6470; --line:#d9dde3; --bg:#f6f7f9; --card:#fff; --ok:#1d7a46; --bad:#b3261e; }}
@media (prefers-color-scheme: dark) {{ :root {{ --ink:#e8eaee; --muted:#a3aab5; --line:#2c323b; --bg:#0f1217; --card:#171b22; }} }}
* {{ box-sizing: border-box; }}
body {{ margin:0; font:15px/1.5 system-ui, sans-serif; color:var(--ink); background:var(--bg); }}
header, main {{ max-width:1320px; margin:0 auto; padding:16px; }}
h1 {{ margin:8px 0; font-size:26px; }} h2 {{ margin:0 0 12px; font-size:22px; }}
.lead {{ color:var(--muted); max-width:80ch; }}
nav ul {{ display:flex; flex-wrap:wrap; gap:8px 16px; padding:0; list-style:none; }}
.board {{ background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; margin:20px 0; }}
.state {{ font-size:13px; font-weight:600; padding:2px 8px; border-radius:99px; vertical-align:middle; }}
.state.ok {{ color:var(--ok); border:1px solid var(--ok); }} .state.bad {{ color:var(--bad); border:1px solid var(--bad); }}
.facts {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr)); gap:16px; }}
table {{ border-collapse:collapse; width:100%; font-size:14px; }} th, td {{ text-align:start; padding:4px 8px; border-bottom:1px solid var(--line); }}
.checks {{ margin:0; padding:0; list-style:none; font-size:13px; }} .checks li {{ padding:2px 0; }}
.checks .ok b {{ color:var(--ok); }} .checks .bad b {{ color:var(--bad); }}
.pairs {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,600px),1fr)); gap:12px; margin-top:12px; }}
.pair {{ margin:0; }} .pair div {{ display:grid; grid-template-columns:1fr 1fr; gap:4px; }}
.pair img, .grid img {{ width:100%; height:auto; display:block; border-radius:6px; border:1px solid var(--line); }}
figcaption {{ font-size:13px; color:var(--muted); margin:4px 0; }}
.grid {{ margin:16px 0 0; max-width:900px; }}
.verdict {{ margin-top:16px; border:1px solid var(--line); border-radius:8px; display:flex; flex-wrap:wrap; gap:12px 20px; align-items:center; }}
.verdict .note {{ flex:1 1 320px; display:flex; gap:8px; align-items:center; }} .verdict textarea {{ flex:1; font:inherit; }}
.actions {{ display:flex; gap:12px; flex-wrap:wrap; }} button {{ font:inherit; padding:6px 14px; border-radius:8px; border:1px solid var(--line); background:var(--card); color:var(--ink); cursor:pointer; }}
details pre {{ white-space:pre-wrap; font-size:13px; }}
@media print {{ .pairs, .grid, .actions, nav {{ display:none; }} .board {{ break-inside:avoid; }} }}
</style></head>
<body>
<header>
  <h1>Modelos 3D de FirmLab · Fase 1 · revisión</h1>
  <p class="lead">Antes y después de cada placa en el visor real de FirmLab (three.js con SwiftShader), con los mismos cuatro ángulos y los dos temas. La columna izquierda de cada par es el modelo de hoy; la derecha, el rediseñado. Las capturas del después usan la luz actual del visor; la grilla 2×2 muestra qué aporta la luz propuesta (R.7). Marca «apruebo» o «cambiar» y exporta tus decisiones a un .md, o imprime la página.</p>
  <div class="actions"><button type="button" id="export">Exportar decisiones (.md)</button><button type="button" onclick="print()">Imprimir</button></div>
  <nav><ul>{toc}</ul></nav>
</header>
<main>{sections}</main>
<script>
document.getElementById("export").addEventListener("click", () => {{
  const lines = ["# Decisiones de la revisión · Fase 1", "", "Fecha: " + new Date().toISOString().slice(0, 10), ""];
  for (const s of document.querySelectorAll(".board")) {{
    const id = s.dataset.board;
    const v = s.querySelector(`input[name="v-${{id}}"]:checked`);
    const n = s.querySelector(`textarea[name="n-${{id}}"]`).value.trim();
    lines.push(`## ${{s.dataset.title}}`, "", `- Decisión: ${{v ? v.value : "sin decidir"}}`, `- Nota: ${{n || "—"}}`, "");
  }}
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\\n")], {{ type: "text/markdown" }}));
  a.download = "decisiones-fase1.md";
  a.click();
  URL.revokeObjectURL(a.href);
}});
</script>
</body></html>
"""
    (OUT / "revision.html").write_text(page)
    print("entregas/revision.html:", len(BOARDS), "placas")


if __name__ == "__main__":
    main()
