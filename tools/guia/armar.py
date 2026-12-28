"""Builds the user guide's PDF from its Markdown (tools/guia/README.md): Markdown to HTML (only what
the guide uses), Chrome prints it, and a second pass writes each section's page in the contents."""
import html, json, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "tools/guia"
SHOTS = ROOT / ".cache/guia"
OUT = ROOT / "docs/guia-de-uso.pdf"
CHROME = sys.argv[1] if len(sys.argv) > 1 else "google-chrome"
VERSION = re.search(r"^## \[?v?(\d+\.\d+\.\d+)", (ROOT / "CHANGELOG.es.md").read_text(), re.M).group(1)


def inline(t: str) -> str:
    t = html.escape(t, quote=False)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    return t


def convert(md: str):
    out, toc, lines, i, chap, sec = [], [], md.split("\n"), 0, 0, 0
    while i < len(lines):
        l = lines[i]
        if not l.strip():
            i += 1
        elif m := re.match(r"(#{1,3}) (.+)", l):
            n, text = len(m[1]), m[2]
            if n == 3:
                out.append(f"<h3>{inline(text)}</h3>")
            else:
                if n == 1:
                    chap, sec = chap + 1, 0
                else:
                    sec += 1
                num = f"{chap}" if n == 1 else f"{chap}.{sec}"
                toc.append((n, num, text))
                tag = "h1 class=cap" if n == 1 else "h2"
                out.append(f"<{tag} id=s{num.replace('.', '-')}>{num}. {inline(text)}</{tag[:2]}>" if n == 1 else f"<h2 id=s{num.replace('.', '-')}>{num} {inline(text)}</h2>")
            i += 1
        elif m := re.match(r"\[\[fig:(\w+)\|(.+)\]\]$", l):
            f = SHOTS / f"{m[1]}.jpg"
            if not f.exists():
                raise SystemExit(f"falta la captura {f}")
            out.append(f'<figure><img src="{f.as_uri()}" alt="{html.escape(m[2])}"><figcaption>{inline(m[2])}</figcaption></figure>')
            i += 1
        elif l.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([inline(c.strip()) for c in lines[i].strip("|").split("|")])
                i += 1
            body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows[2:])
            out.append("<table><thead><tr>" + "".join(f"<th>{c}</th>" for c in rows[0]) + f"</tr></thead><tbody>{body}</tbody></table>")
        elif re.match(r"(- |\d+\. )", l):
            tag = "ul" if l.startswith("-") else "ol"
            out.append(f"<{tag}>")
            while i < len(lines) and (m := re.match(r"(?:- |\d+\. )(.+)", lines[i])):
                out.append(f"<li>{inline(m[1])}</li>")
                i += 1
            out.append(f"</{tag}>")
        elif l.startswith("> "):
            out.append(f"<blockquote>{inline(l[2:])}</blockquote>")
            i += 1
        else:
            out.append(f"<p>{inline(l)}</p>")
            i += 1
    return "\n".join(out), toc


def pages(pdf: Path, toc):
    """The page of each heading: the first one, in order, with its line."""
    text = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, check=True).stdout.split("\f")
    norm = lambda s: re.sub(r"[\s*`]+", "", s)
    first = next(k for k, p in enumerate(text) if k > 1 and norm(p).startswith(norm(f"1. {toc[0][2]}")))
    found, at = [], first
    for n, num, title in toc:
        want = norm(f"{num}. {title}" if n == 1 else f"{num} {title}")
        at = next(k for k in range(at, len(text)) if any(norm(x).startswith(want[:45]) for x in text[k].split("\n")))
        found.append(at + 1)
    return found


def render(body, toc, nums, pdf: Path):
    index = "".join(
        f'<a class=n{n} href="#s{num.replace(".", "-")}"><span>{num}{"." if n == 1 else ""} {inline(t)}</span><i></i><span>{p}</span></a>'
        for (n, num, t), p in zip(toc, nums))
    doc = f"""<!doctype html><html lang=es><meta charset=utf-8><title>Guía de uso de FirmLab</title>
<style>{(HERE / 'estilo.css').read_text()}</style>
<section class=tapa><h1>Guía de uso<br>de FirmLab</h1><p>Cómo programar, simular y diseñar con la plataforma, paso a paso.</p>
<img src="{(SHOTS / 'motor.jpg').as_uri()}" alt=""><footer>Diciembre de 2026 · FirmLab {VERSION}, con las novedades en preparación</footer></section>
<nav><h2>Contenido</h2>{index}</nav>{body}</html>"""
    with tempfile.TemporaryDirectory() as d:
        page = Path(d) / "guia.html"
        page.write_text(doc)
        subprocess.run([CHROME, "--headless", "--no-sandbox", "--disable-gpu", f"--user-data-dir={d}/perfil", "--allow-file-access-from-files",
                        "--no-pdf-header-footer", "--generate-pdf-document-outline", f"--print-to-pdf={pdf}", page.as_uri()],
                       check=True, capture_output=True, timeout=100)


body, toc = convert((HERE / "guia.es.md").read_text())
with tempfile.TemporaryDirectory() as t:
    draft = Path(t) / "borrador.pdf"
    render(body, toc, ["00"] * len(toc), draft)
    nums = pages(draft, toc)
render(body, toc, nums, OUT)
assert pages(OUT, toc) == nums, "el índice movió las páginas"
print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size / 1e6:.1f} MB, {len(toc)} entradas en el índice")
