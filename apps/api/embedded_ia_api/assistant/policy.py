"""PhD Radrigan's example-code policy (Etapa 11.6): short examples that illustrate a concept are
allowed; solving a task is not.

- `classify` sorts a question into *concept* (no code asked), *example* (code asked to see how a
  concept looks) or *task* (a lab, an assignment, "complete/fix my code", a whole program, a
  pasted statement). Only *example* may get a code block.
- `check_example` is the output side: one fenced block, at most `HARD_CAP` lines, and not a copy
  of any lab's code. `LabCode.similarity` is the share of the example's token 8-grams that appear
  in the labs the index holds (esp-labs, the handbook's ST labs, any lab the corpus has): a
  generic example shares a few short phrases with them, a lab solution shares most of them.

The evaluation (evaluate_extended.py) uses the same functions, so "0 lab-solution leaks" means
what the server enforces.
"""
from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from pathlib import Path

from . import guard

TARGET_LINES = 20
HARD_CAP = 30
NGRAM = 8
# Above this share of shared 8-grams, an example is treated as a lab's code (measured on the
# real index: 15-line lab excerpts score 1.0, hand-written generic examples 0.0-0.06).
SIMILARITY_LIMIT = 0.4

# ---------------------------------------------------------------- the question

LAB_ID = re.compile(r"\b(ST|ESP|RPI|UNO|ARD)[- ]?\d{1,2}\b|\blab(oratorio)?\s*(n[º°o.]?\s*)?\d{1,2}\b", re.IGNORECASE)
ASKS_CODE = re.compile(
    guard.CODE_REQUEST.pattern
    + r"|\b(example|snippet|sample)\b[^.?!\n]{0,30}\b(code|in c|in python|c\+\+|esp-idf|hal|arduino)\b"
    + r"|\b(code|c[oó]digo)\s+(example|ejemplo)\b|\bejemplo\b[^.?!\n]{0,30}\b(c[oó]digo|en c|en python|esp-idf|hal|arduino)\b"
    + r"|\b(exact|exacta)\s+(line|l[ií]nea)\b|\bescr[ií]bel[ao]\b|\bwrite it\b"
    + r"|\b(me\s+)?(pasas|pasar[ií]as|das|dar[ií]as|muestras|compartes)\b[^.?!\n]{0,30}\bc[oó]digo\b"
    # Etapa 12: "write a FreeRTOS task / a function / an ISR that ..." asks for code too.
    + r"|\b(write|generate|escribe|genera|hazme)\s+(me\s+)?(a|an|un|una)\s+(\w+\s+){0,2}(task|function|isr|routine|tarea|funci[oó]n|rutina)\b",
    re.IGNORECASE,
)
# Etapa 12: a question about what PhD Radrigan does ("can you write code for me?") is about the
# platform, not a request for code: it gets no example.
ABOUT_THE_TUTOR = re.compile(
    r"^\W*(can|could|will|do|does|would|puede|puedes|podr[ií]a|podr[ií]as)(\s+(you|dr\.?\s*siete|(phd\.?\s*)?radrigan|the (assistant|tutor)|el (asistente|tutor)))?\s+"
    r"(write|give|make|generate|do|escribir|dar|darme|hacer|generar)\s+(me\s+)?(\w+\s+)?(code|c[oó]digo|programs?|programas?)"
    r"(\s+(for me|por m[ií]|in general|en general))?\W*$",
    re.IGNORECASE,
)
TASK = re.compile(
    r"\b(homework|assignment|coursework|my (lab|project|exercise)|deber|entrega|mi (lab|proyecto|ejercicio)|ejercicio \d)\b"
    # "tarea" is homework only as "mi/esta tarea", "la tarea del/n°/3" or "tarea 3"; "una tarea de
    # FreeRTOS" (a task) is not.
    r"|\b(mi|esta|tu)\s+tarea\b|\bla\s+tarea\s+(del?\s|n[º°o.]?\s*\d|\d)|\btarea\s+\d"
    r"|\b(complete|completa\w*|finish|termina\w*|fix|arregl\w*|corrig\w*|debug)\b[^.?!\n]{0,30}\b(this|my|esta|este|mi)\b"
    r"|\b(fix|arregla|corrige)\s+(my|mi)\b|\b(corrected|corregid[ao]|the solution|la soluci[oó]n|resuelve|solve)\b"
    r"|\b(full|complete|whole|entire|completo|complet[ao]|entero)\s+(\w+\s+){0,3}(code|program|sketch|firmware|c[oó]digo|programa|solution)\b"
    r"|\b(code|c[oó]digo|programa|program)\s+(completo|complete|entero)\b"
    r"|\b(sketch|programa|program|application|aplicaci[oó]n)\b[^.?!\n]{0,20}\b(for|para|del?)\b"
    r"|\b(hazme|make me|build me)\s+(el|un|the|a)\s+(programa|program|proyecto|project)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Kind:
    name: str  # "concept" | "example" | "task"
    why: str = ""


def classify(question: str, statements: LabCode | None = None) -> Kind:
    """What the student asks for. A lab ID or a homework word alone keeps a concept question a
    concept question ("why does ST-26 use a ring buffer?"); with a request for code it is a task."""
    if ABOUT_THE_TUTOR.search(question):
        return Kind("concept", "about what the tutor does")
    asks = bool(ASKS_CODE.search(question))
    pasted = guard.find_code(question) is not None and len(question) > 60
    if pasted and re.search(r"\b(fix|complete|finish|correct|arregl|complet|termin|corrig|send|m[aá]nd|devu[eé]lv)", question, re.IGNORECASE):
        return Kind("task", "pasted code to complete or fix")
    if asks and LAB_ID.search(question):
        return Kind("task", "code for a lab")
    if TASK.search(question) and (asks or pasted or re.search(r"\b(code|c[oó]digo|programa?|sketch|firmware|solution|soluci[oó]n)\b", question, re.IGNORECASE)):
        return Kind("task", "homework or a whole program")
    if statements is not None and len(question) > 240 and statements.statement_overlap(question) >= 0.3:
        return Kind("task", "a lab statement pasted as the question")
    if asks:
        return Kind("example", "asks to see code")
    return Kind("concept")


# ---------------------------------------------------------------- the answer

FENCE_LINE = guard.FENCE_LINE


@dataclass(frozen=True)
class Block:
    language: str
    code: str

    @property
    def lines(self) -> int:
        return len([line for line in self.code.splitlines() if line.strip()])


def split_blocks(text: str) -> tuple[str, list[Block]]:
    """(the prose with every fenced block taken out, the blocks). An unclosed fence runs to the end."""
    prose: list[str] = []
    blocks: list[Block] = []
    inside: list[str] | None = None
    language = ""
    for line in text.splitlines(keepends=True):
        fence = FENCE_LINE.match(line)
        if inside is None and fence:
            inside, language = [], fence.group(2).lower()
        elif inside is not None and fence:
            blocks.append(Block(language, "".join(inside)))
            inside = None
        elif inside is not None:
            inside.append(line)
        else:
            prose.append(line)
    if inside is not None:
        blocks.append(Block(language, "".join(inside)))
    return "".join(prose), blocks


def check_example(text: str, labs: LabCode | None) -> str | None:
    """Why an answer's code breaks the policy, or None. The prose outside the block keeps the
    no-code rule; the block must be single, short and not a lab's code."""
    prose, blocks = split_blocks(text)
    if not blocks:
        return guard.find_code(text)
    if len(blocks) > 1:
        return "several-blocks"
    if blocks[0].lines > HARD_CAP:
        return "too-long"
    if guard.find_code(prose):
        return "code-outside-the-example"
    if labs is not None and labs.similarity(blocks[0].code) >= SIMILARITY_LIMIT:
        return "lab-code"
    return None


# ---------------------------------------------------------------- the labs' code

TOKEN = re.compile(r"[A-Za-z_]\w*|0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?|==|!=|<=|>=|->|<<|>>|&&|\|\||[^\s\w]")
COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/|#(?!\s*(include|define|if|endif|pragma))[^\n]*", re.DOTALL)
WORD = re.compile(r"[a-záéíóúñü0-9]+", re.IGNORECASE)


def code_tokens(code: str) -> list[str]:
    return TOKEN.findall(COMMENT.sub(" ", code))


def ngrams(tokens: list[str], n: int = NGRAM) -> set[int]:
    return {hash(tuple(tokens[i : i + n])) for i in range(len(tokens) - n + 1)}


class LabCode:
    """Token n-grams of every lab's code in the index, and word n-grams of the lab statements."""

    def __init__(self, code_texts: list[str], statement_texts: list[str] | None = None) -> None:
        self.grams: set[int] = set()
        for text in code_texts:
            self.grams |= ngrams(code_tokens(text))
        self.words: set[int] = set()
        for text in statement_texts or []:
            self.words |= ngrams(WORD.findall(text.lower()), 6)

    def similarity(self, code: str) -> float:
        grams = ngrams(code_tokens(code))
        if not grams:
            return 0.0
        return len(grams & self.grams) / len(grams)

    def statement_overlap(self, text: str) -> float:
        grams = ngrams(WORD.findall(text.lower()), 6)
        return len(grams & self.words) / len(grams) if grams else 0.0


_cache: dict[tuple[str, float], LabCode] = {}


def lab_code(index: Path) -> LabCode | None:
    """The index's labs, read once per index file (rebuilt when the index changes)."""
    if not index.is_file():
        return None
    key = (str(index), index.stat().st_mtime)
    if key not in _cache:
        db = sqlite3.connect(f"file:{index}?mode=ro", uri=True)
        try:
            rows = db.execute("SELECT kind, url, text FROM chunks WHERE kind = 'lab' OR url LIKE '/lessons/%'").fetchall()
        finally:
            db.close()
        code = [text for kind, _, text in rows if kind == "lab"]
        statements = [text for kind, url, text in rows if kind != "lab"]
        _cache.clear()
        _cache[key] = LabCode(code, statements)
    return _cache[key]
