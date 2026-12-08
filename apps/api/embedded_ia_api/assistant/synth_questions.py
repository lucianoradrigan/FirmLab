"""Synthetic questions from the handbooks (Etapa 11.7): grows the evaluation with one question per
sampled section, each expecting its own section as the source.

    python3 -m embedded_ia_api.assistant.synth_questions [--n 90] [--seed 11]

The sample is stratified (both handbooks in proportion, labs and appendices included) and fixed by
the seed, so the set is reproducible; the model writes the question (in English or Spanish, half
each) from the section's text, without its title, the way a student who has not read the section
would ask. Questions that repeat the title or are not a question are dropped. Output:
eval_synthetic.json next to this file, which is versioned and reviewed by sampling (see
docs/asistente.md). The evaluation reads it with --set synthetic or --set all.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import random
import re
import sqlite3
from pathlib import Path

from embedded_ia_api import settings
from embedded_ia_api.assistant import llm

HERE = Path(__file__).resolve().parent
OUT = HERE / "eval_synthetic.json"

PROMPT = {
    "en": "Here is a passage from a course handbook on embedded systems and PCB design.\n\n{text}\n\n"
    "Write ONE question that a student could ask and that this passage answers. Ask about the idea, in your own "
    "words; do not quote the passage's title, do not mention 'the passage' or 'the handbook'. At most 25 words. "
    "Reply with the question only, in English.",
    "es": "Este es un pasaje de un handbook de un curso de sistemas embebidos y diseño de PCB.\n\n{text}\n\n"
    "Escribe UNA pregunta que un estudiante podría hacer y que este pasaje responde. Pregunta por la idea, con tus "
    "palabras; no cites el título del pasaje ni menciones 'el pasaje' o 'el handbook'. Máximo 25 palabras. "
    "Responde solo con la pregunta, en español.",
}


def sample(db: sqlite3.Connection, n: int, seed: int) -> list[tuple[str, str, str, str]]:
    """(id, title, url, text) of n sections with enough text, stratified by handbook."""
    rows = db.execute(
        "SELECT id, title, url, text FROM chunks WHERE kind = 'theory' AND length(text) > 700 ORDER BY id"
    ).fetchall()
    rng = random.Random(seed)
    by_book: dict[str, list] = {}
    for row in rows:
        by_book.setdefault(row[0].split("/")[0], []).append(row)
    out = []
    for book, items in sorted(by_book.items()):
        # One chunk per section page: several chunks of one page would test the same thing.
        pages: dict[str, tuple] = {}
        for item in items:
            pages.setdefault(item[2], item)
        share = round(n * len(pages) / sum(len({i[2] for i in v}) for v in by_book.values()))
        out += rng.sample(sorted(pages.values()), min(share, len(pages)))
    return out


def unit_of(url: str) -> str:
    """The expected source: the unit's path (a cited chunk of the same unit counts)."""
    return url.split("?")[0]


def clean(question: str) -> str | None:
    q = question.strip().strip('"«»').splitlines()[0].strip() if question.strip() else ""
    if not q.endswith("?") or len(q) < 15 or len(q.split()) > 40:
        return None
    if re.search(r"\b(passage|pasaje|handbook)\b", q, re.IGNORECASE):
        return None
    return q


async def ask_model(text: str, locale: str) -> str:
    pieces = []
    async for piece in llm.chat([{"role": "user", "content": PROMPT[locale].format(text=text[:1800])}], {}):
        pieces.append(piece)
    return "".join(pieces)


async def run(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--n", type=int, default=90)
    parser.add_argument("--seed", type=int, default=11)
    args = parser.parse_args(argv)
    db = sqlite3.connect(settings.ASSISTANT_INDEX)
    try:
        picked = sample(db, args.n, args.seed)
    finally:
        db.close()
    cases = []
    for i, (cid, title, url, text) in enumerate(picked, start=1):
        locale = "es" if i % 2 == 0 else "en"
        question = clean(await ask_model(text, locale))
        print(f"[{i}/{len(picked)}] {cid[:70]} → {question}", flush=True)
        if question and title.split(" › ")[-1].lower() not in question.lower():
            cases.append(
                {
                    "id": f"synthetic-{len(cases) + 1:03d}",
                    "category": "synthetic",
                    "q": question,
                    "locale": locale,
                    "expect": [unit_of(url)],
                    "section": title,
                }
            )
    OUT.write_text(
        json.dumps(
            {
                "$comment": "Etapa 11.7: synthetic questions, one per sampled handbook section (synth_questions.py, "
                f"model {settings.ASSISTANT_MODEL}, seed {args.seed}). Reviewed by sampling; edit or drop bad ones by hand.",
                "cases": cases,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(cases)} questions → {OUT}")


if __name__ == "__main__":
    asyncio.run(run())
