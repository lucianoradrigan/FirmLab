"""Builds the retrieval index: `make assistant-index` (needs the ollama profile and its models).

    python3 -m embedded_ia_api.assistant.index [--if-stale]
"""
from __future__ import annotations

import json
import sys

from .. import settings
from . import corpus, llm, store


def main(argv: list[str]) -> int:
    chunks = corpus.chunks()
    if "--if-stale" in argv and settings.ASSISTANT_INDEX.is_file():
        db = store.connect(settings.ASSISTANT_INDEX)
        try:
            info = store.meta(db)
        finally:
            db.close()
        if info.get("corpus") == store.corpus_hash(chunks) and info.get("model") == settings.ASSISTANT_EMBED_MODEL:
            print(json.dumps({"up_to_date": True, **info}))
            return 0
    print(f"indexing {len(chunks)} chunks with {settings.ASSISTANT_EMBED_MODEL} (unchanged ones keep their embedding)…", file=sys.stderr)
    previous = store.previous_vectors(settings.ASSISTANT_INDEX, settings.ASSISTANT_EMBED_MODEL)
    info = store.build(settings.ASSISTANT_INDEX, chunks, llm.embed_sync, settings.ASSISTANT_EMBED_MODEL, previous)
    print(json.dumps(info))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
