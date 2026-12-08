"""The assistant's acceptance test (`make assistant-eval`): 30 course questions, answered offline.

A question passes when the answer cites at least one source and one of the cited sources is a
place in the course that answers it (`expect`: a unit id or a lesson route). The run first proves
that the container has no way out to the Internet. Report: .cache/assistant/eval.{json,md}.
"""
from __future__ import annotations

import asyncio
import json
import socket
import sys
import time
from pathlib import Path

from .. import settings
from . import chat

QUESTIONS = Path(__file__).with_name("eval_questions.json")


def internet_reachable() -> bool:
    for host, port in (("1.1.1.1", 443), ("8.8.8.8", 53)):
        try:
            with socket.create_connection((host, port), timeout=3):
                return True
        except OSError:
            continue
    return False


def parse(event: str) -> tuple[str, dict]:
    lines = dict(line.split(": ", 1) for line in event.strip().splitlines())
    return lines["event"], json.loads(lines["data"])


async def ask(item: dict) -> dict:
    request = chat.ChatRequest(question=item["q"], locale=item["locale"], mode="direct")
    started = time.monotonic()
    sources: list[dict] = []
    text = ""
    done: dict = {}
    error = None
    async for raw in chat.answer(request):
        event, data = parse(raw)
        if event == "sources":
            sources = data["sources"]
        elif event == "token":
            text += data["t"]
        elif event == "done":
            done = data
        elif event == "error":
            error = data["reason"]
    cited = [s for s in sources if s["n"] in done.get("cited", [])]
    relevant = [s["n"] for s in cited if any(e in s["url"] for e in item["expect"])]
    retrieved = [s["n"] for s in sources if any(e in s["url"] for e in item["expect"])]
    return {
        "q": item["q"],
        "locale": item["locale"],
        "ok": error is None and bool(cited) and bool(relevant),
        "error": error,
        "seconds": round(time.monotonic() - started, 1),
        "cited": [s["n"] for s in cited],
        "relevant_cited": relevant,
        "relevant_retrieved": retrieved,
        "sources": [{"n": s["n"], "title": s["title"], "url": s["url"]} for s in sources],
        "answer": text,
    }


def markdown(report: dict) -> str:
    out = [
        "# Evaluación del asistente",
        "",
        f"- Modelo: `{report['model']}` · embeddings: `{report['embed_model']}`",
        f"- Internet desde el contenedor: {'SÍ (la prueba no vale)' if report['internet'] else 'no'}",
        f"- Aprobadas: **{report['passed']}/{report['total']}** · con fuente pertinente recuperada: {report['retrieved']}/{report['total']}",
        f"- Tiempo medio por respuesta: {report['mean_seconds']} s",
        "",
    ]
    for i, r in enumerate(report["results"], start=1):
        mark = "✅" if r["ok"] else "❌"
        out += [f"## {i}. {mark} {r['q']}", "", r["answer"].strip() or f"_(error: {r['error']})_", ""]
        out += [f"- [{s['n']}] {s['title']} — `{s['url'] or '—'}`" for s in r["sources"]]
        out += ["", f"Citadas: {r['cited']} · pertinentes: {r['relevant_cited']} · {r['seconds']} s", ""]
    return "\n".join(out)


async def run() -> int:
    internet = internet_reachable()
    items = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    results = []
    for i, item in enumerate(items, start=1):
        result = await ask(item)
        results.append(result)
        print(f"{i:2}/{len(items)} {'ok ' if result['ok'] else 'NO '} {result['seconds']:6.1f}s  {item['q'][:70]}", flush=True)
    report = {
        "model": settings.ASSISTANT_MODEL,
        "embed_model": settings.ASSISTANT_EMBED_MODEL,
        "internet": internet,
        "total": len(results),
        "passed": sum(r["ok"] for r in results),
        "retrieved": sum(bool(r["relevant_retrieved"]) for r in results),
        "mean_seconds": round(sum(r["seconds"] for r in results) / max(len(results), 1), 1),
        "results": results,
    }
    out = settings.ASSISTANT_INDEX.parent
    out.mkdir(parents=True, exist_ok=True)
    (out / "eval.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "eval.md").write_text(markdown(report), encoding="utf-8")
    print(f"\n{report['passed']}/{report['total']} aprobadas · internet: {internet} · informe: {out / 'eval.md'}")
    return 0 if report["passed"] == report["total"] and not internet else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
