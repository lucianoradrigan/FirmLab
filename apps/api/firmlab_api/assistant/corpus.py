"""What the assistant may cite: the two handbooks (their theory JSON) and the labs' code, and for
Colegio (Etapa 24.5) only Colegio's own content: its projects, glossary and parts in both languages
and each project's starting code (never a challenge's solution). Colegio chunks have ids that start
with "colegio/": the search keeps the two apart.

Each chunk is a piece of one section with a breadcrumb ("Firmware handbook › 14 ADC… › 14.1 …")
and the guide route that opens it, so an answer's [n] always leads the student to the place.
Everything here is the author's (MIT) or esp-labs' (MIT); third-party material is not in the repo.
"""
from __future__ import annotations

import json
import re
from collections.abc import Iterator
from dataclasses import dataclass, replace
from pathlib import Path

from .. import settings
from . import catalog

MAX_CHARS = 2200
TARGET_CHARS = 1500
SOURCE_SUFFIXES = {".c", ".h", ".cpp", ".hpp"}


@dataclass(frozen=True)
class Chunk:
    id: str
    kind: str  # "theory" | "lab" | "help" | "page"
    title: str  # breadcrumb shown with the citation
    url: str  # guide route: /theory/<course>/<unit>?at=<anchor>, /lessons/<id>/code, /help/<id>, or ""
    text: str
    # The boards a lab or page is written for (from the route catalog); empty: any board.
    boards: tuple[str, ...] = ()


# ------------------------------------------------------------------ theory JSON -> text

def inline(nodes: list[dict]) -> str:
    out: list[str] = []
    for n in nodes:
        t = n.get("t")
        if t == "text":
            out.append(n["v"])
        elif t == "code":
            out.append(f"`{n['v']}`")
        elif t == "math":
            out.append(f"${n['v']}$")
        elif t == "br":
            out.append("\n")
        elif "c" in n:
            out.append(inline(n["c"]))
    return "".join(out)


def block(b: dict) -> str:
    t = b.get("t")
    if t == "p":
        return inline(b["c"])
    if t == "h":
        return f"{b.get('n', '')} {inline(b['c'])}".strip()
    if t == "list":
        return "\n".join(f"- {' '.join(block(x) for x in item)}" for item in b["items"])
    if t == "code":
        return f"```{b.get('lang', '')}\n{b['v']}\n```"
    if t == "math":
        return f"$${b['v']}$$"
    if t == "fig":
        caption = inline(b.get("caption", [])) or b.get("alt", "")
        return f"Figure {b.get('n', '')}: {caption}".replace("  ", " ")
    if t == "table":
        rows = [
            " | ".join(" ".join(block(x) for x in cell["c"]) for cell in row)
            for row in [*b["head"], *b["rows"]]
        ]
        caption = inline(b.get("caption", []))
        head = [f"Table {b.get('n', '')}: {caption}".replace("  ", " ")] if caption else []
        return "\n".join([*head, *rows])
    if t == "box":
        title = inline(b.get("title", []))
        body = "\n".join(block(x) for x in b["c"])
        return f"[{b.get('kind', 'note')}{': ' + title if title else ''}]\n{body}"
    if t == "quote":
        return "\n".join(block(x) for x in b["c"])
    if t == "defs":
        return "\n".join(f"{inline(d['term'])}: {' '.join(block(x) for x in d['c'])}" for d in b["items"])
    return ""


def split(text: str) -> list[str]:
    """Long sections are cut at paragraph boundaries into pieces of about TARGET_CHARS."""
    if len(text) <= MAX_CHARS:
        return [text]
    pieces: list[str] = []
    current = ""
    for para in text.split("\n\n"):
        if current and len(current) + len(para) > TARGET_CHARS:
            pieces.append(current)
            current = ""
        current = f"{current}\n\n{para}" if current else para
        while len(current) > MAX_CHARS:  # one huge paragraph (a long table or listing)
            pieces.append(current[:TARGET_CHARS])
            current = current[TARGET_CHARS:]
    if current:
        pieces.append(current)
    return pieces


def theory_chunks(course_dir: Path) -> Iterator[Chunk]:
    course = course_dir.name
    index = json.loads((course_dir / "theory" / "index.json").read_text(encoding="utf-8"))
    book = index["title"]
    for path in sorted((course_dir / "theory" / "units").glob("*.json")):
        unit = json.loads(path.read_text(encoding="utf-8"))
        unit_title = f"{unit.get('n', '')} {unit['title']}".strip()
        # (anchor, heading, paragraphs): the unit's opening text, then one section per heading.
        sections: list[tuple[str | None, str, list[str]]] = [(None, unit_title, [])]
        for b in unit["blocks"]:
            if b.get("t") == "h" and b.get("level", 1) <= 2:
                sections.append((b.get("id"), f"{b.get('n', '')} {inline(b['c'])}".strip(), []))
                continue
            text = block(b).strip()
            if text:
                sections[-1][2].append(text)
        for anchor, heading, parts in sections:
            if not parts:
                continue
            crumb = f"{book} › {unit_title}" + (f" › {heading}" if anchor else "")
            url = f"/theory/{course}/{unit['id']}" + (f"?at={anchor}" if anchor else "")
            for i, piece in enumerate(split("\n\n".join(parts))):
                yield Chunk(f"{course}/{unit['id']}#{anchor or ''}/{i}", "theory", crumb, url, piece)


# ------------------------------------------------------------------ lab code

# Lesson ids look like 02, 03b, B3, W1, ST-26 (panel and step ids are words).
LESSON_ID = re.compile(r'^\s+id: "((?:[A-Z]{1,2}-?)?\d+[a-z]?)"', re.MULTILINE)
LAB_DIR = re.compile(r"-d\s+labs/([\w.-]+)")


def lesson_of_lab(lessons_dir: Path) -> dict[str, str]:
    """esp-labs folder -> lesson id, from each lesson's command (`pio run -d labs/02-led …`)."""
    found: dict[str, str] = {}
    for path in sorted(lessons_dir.rglob("*.ts")):
        text = path.read_text(encoding="utf-8")
        ids = [(m.start(), m.group(1)) for m in LESSON_ID.finditer(text)]
        for m in LAB_DIR.finditer(text):
            owner = [lesson for start, lesson in ids if start < m.start()]
            if owner:
                found.setdefault(m.group(1), owner[-1])
    return found


def source_files(folder: Path) -> list[Path]:
    return sorted(p for p in folder.iterdir() if p.is_file() and p.suffix in SOURCE_SUFFIXES) if folder.is_dir() else []


def file_chunks(path: Path, prefix: str, title: str, url: str) -> Iterator[Chunk]:
    text = re.sub(r"\n{3,}", "\n\n", path.read_text(encoding="utf-8", errors="replace"))
    for i, piece in enumerate(split(text)):
        yield Chunk(f"{prefix}/{path.name}/{i}", "lab", f"{title} › {path.name}", url, piece)


def lab_chunks(repo: Path) -> Iterator[Chunk]:
    lessons_dir = repo / "apps" / "web" / "src" / "content" / "lessons"
    lessons = lesson_of_lab(lessons_dir) if lessons_dir.is_dir() else {}
    labs = repo / "upstream" / "esp-labs" / "labs"
    for lab in sorted(p for p in labs.iterdir() if p.is_dir()) if labs.is_dir() else []:
        lesson = lessons.get(lab.name)
        url = f"/lessons/{lesson}/code" if lesson else ""
        readme = lab / "README.md"
        for f in [readme] if readme.is_file() else []:
            yield from file_chunks(f, f"lab/{lab.name}", f"esp-labs › {lab.name}", url)
        for f in source_files(lab / "src"):
            yield from file_chunks(f, f"lab/{lab.name}", f"esp-labs › {lab.name}", url)
    # The firmware handbook's ST-2x labs (their C is what the NUCLEO lessons build).
    stm32 = lessons_dir / "stm32.ts"
    stm32_lessons = set(LESSON_ID.findall(stm32.read_text(encoding="utf-8"))) if stm32.is_file() else set()
    handbook = repo / "packs" / "courses" / "firmware-v9" / "source" / "lab_projects" / "09_expanded"
    for lab in sorted(p for p in handbook.iterdir() if p.is_dir()) if handbook.is_dir() else []:
        url = f"/lessons/{lab.name}/code" if lab.name in stm32_lessons else ""
        for f in source_files(lab):
            yield from file_chunks(f, f"lab/{lab.name}", f"Firmware handbook lab {lab.name}", url)


# ------------------------------------------------------------------ platform help and pages

FRONT = re.compile(r"^---\n(.*?)\n---\n", re.DOTALL)


def help_chunks(help_dir: Path) -> Iterator[Chunk]:
    """docs/help/<lang>/<id>.md: how to use the platform, in both languages, linked to #/help/<id>."""
    for path in sorted(help_dir.glob("*/*.md")):
        lang, page = path.parent.name, path.stem
        text = path.read_text(encoding="utf-8")
        front = FRONT.match(text)
        meta = dict(line.split(":", 1) for line in (front.group(1) if front else "").splitlines() if ":" in line)
        title = meta.get("title", page).strip()
        body = text[front.end():] if front else text
        label = "Platform help" if lang == "en" else "Ayuda de la plataforma"
        for i, piece in enumerate(split(f"{meta.get('summary', '').strip()}\n\n{body.strip()}")):
            yield Chunk(f"help/{lang}/{page}/{i}", "help", f"{label} › {title}", f"/help/{page}", piece)


PAGE_KINDS = {"page", "lesson", "calculator", "board", "tutorial"}


def page_chunks(routes: dict[str, catalog.Route]) -> Iterator[Chunk]:
    """The route catalog's pages, so retrieval can answer "where is…?" with a page, not only text."""
    for r in routes.values():
        if r.kind not in PAGE_KINDS:
            continue
        text = f"{r.title['en']}: {r.text['en']}\n{r.title['es']}: {r.text['es']}"
        prefix = "colegio/page" if r.nivel == "colegio" else "page"
        yield Chunk(f"{prefix}{r.route}", "page", f"Platform page › {r.title['en']}", r.route, text, r.boards)


# ------------------------------------------------------------------ Colegio (Etapa 24.5)

COLEGIO = "colegio/"
COLEGIO_LABEL = {"es": "Colegio", "en": "School"}


def is_colegio(chunk: Chunk) -> bool:
    return chunk.id.startswith(COLEGIO)


def colegio_chunks(repo: Path) -> Iterator[Chunk]:
    """Colegio's projects, glossary and parts (apps/web/src/locales/<lang>/colegio.json) and each
    project's starting sketch. The solutions (labs/COL-xx/solucion) are never read."""
    uno = ("arduino-uno-r3",)
    for lang in ("es", "en"):
        path = repo / "apps" / "web" / "src" / "locales" / lang / "colegio.json"
        if not path.is_file():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        label = COLEGIO_LABEL[lang]
        for pid, p in data.get("projects", {}).items():
            parts = [p.get("goal", "")]
            for key in ("build", "safety", "guided", "learned"):
                parts.append("\n".join(f"- {x}" for x in p.get(key, [])))
            parts.append(p.get("challenge", ""))
            text = "\n\n".join(x for x in parts if x)
            for i, piece in enumerate(split(text)):
                yield Chunk(f"{COLEGIO}project/{lang}/{pid}/{i}", "colegio", f"{label} › {p.get('title', pid)}", f"/colegio/proyectos/{pid}", piece, uno)
        terms = data.get("glossary", {}).get("terms", [])
        glossary = "\n".join(f"{t['term']}: {t['text']}" for t in terms)
        for i, piece in enumerate(split(glossary)):
            yield Chunk(f"{COLEGIO}glossary/{lang}/{i}", "colegio", f"{label} › {data['glossary'].get('title', 'Glossary')}", "/colegio/glosario", piece)
        if power := data.get("power"):
            title = {"es": "Alimentación: USB y portapilas", "en": "Power: USB and the battery holder"}[lang]
            yield Chunk(f"{COLEGIO}power/{lang}", "colegio", f"{label} › {title}", "/colegio/piezas", "\n".join([title, *power.values()]))
        # T2c.3: the same with the LiPo kit; the search gives it only where the course allows it.
        if lipo := data.get("lipo", {}).get("rule"):
            title = {"es": "Alimentación con el kit LiPo del curso", "en": "Power with the course's LiPo kit"}[lang]
            yield Chunk(f"{COLEGIO}lipo/{lang}", "colegio", f"{label} › {title}", "/colegio/proyectos/COL-13", "\n".join([title, *lipo.values()]))
        for part, info in data.get("parts", {}).items():
            text = "\n".join([info.get("what", ""), info.get("how", ""), *[f"- {c}" for c in info.get("care", [])]])
            yield Chunk(f"{COLEGIO}part/{lang}/{part}", "colegio", f"{label} › {part}", f"/colegio/piezas/{part}", text.strip()[:MAX_CHARS])
    labs = repo / "packs" / "firmware" / "arduino-uno-r3" / "labs"
    for lab in sorted(labs.glob("COL-*")) if labs.is_dir() else []:
        for f in source_files(lab / "src"):
            for c in file_chunks(f, f"{COLEGIO}code/{lab.name}", f"{lab.name}", f"/colegio/proyectos/{lab.name}"):
                yield replace(c, boards=uno)


def with_boards(chunk: Chunk, routes: dict[str, catalog.Route]) -> Chunk:
    """A lab's code is for the boards of its lesson."""
    route = routes.get(chunk.url.removesuffix("/code")) if chunk.url else None
    return replace(chunk, boards=route.boards) if route and route.boards else chunk


def chunks(repo: Path | None = None) -> list[Chunk]:
    repo = repo or settings.REPO
    routes = catalog.load(repo / "packs" / "routes" / "catalog.json")
    out: list[Chunk] = []
    for course in ("firmware-v9", "pcb-v12"):
        course_dir = repo / "packs" / "courses" / course
        if (course_dir / "theory" / "index.json").is_file():
            out.extend(theory_chunks(course_dir))
    out.extend(with_boards(c, routes) for c in lab_chunks(repo))
    out.extend(help_chunks(repo / "docs" / "help"))
    out.extend(page_chunks(routes))
    out.extend(colegio_chunks(repo))
    return out
