"""The retrieval index: one SQLite file with the chunks, a full-text index and their embeddings.

Search is hybrid: BM25 over FTS5 finds exact terms (`HAL_UART_Receive_IT`, `LEDC`, "clearance"),
the embeddings find meaning across languages (a Spanish question, the English handbooks), and the
two rankings are fused by reciprocal rank. Built by `make assistant-index`; read-only afterwards.
"""
from __future__ import annotations

import hashlib
import re
import sqlite3
import struct
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import sqlite_vec

from .. import colegio as sections
from .corpus import Chunk

RRF_K = 60
CANDIDATES = 24
WORD = re.compile(r"\w{2,}")  # Unicode: "qué", "señal" stay whole


@dataclass(frozen=True)
class Hit:
    chunk: Chunk
    score: float
    # Cosine distance to the question when the vector search found it (lower is closer).
    distance: float | None = None


def _blob(vector: Sequence[float]) -> bytes:
    return struct.pack(f"{len(vector)}f", *vector)


def connect(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True, check_same_thread=False) if path.exists() else sqlite3.connect(path)
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.enable_load_extension(False)
    return db


def corpus_hash(chunks: Sequence[Chunk]) -> str:
    h = hashlib.sha256()
    for c in chunks:
        h.update(f"{c.id}\0{c.title}\0{c.url}\0{c.text}\0".encode())
    return h.hexdigest()[:16]


def embedded_text(c: Chunk) -> str:
    # The breadcrumb goes into the embedding: "14.1 Source impedance" is half of what a chunk is about.
    return f"{c.title}\n\n{c.text}"


def _key(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def previous_vectors(path: Path, model: str) -> dict[str, list[float]]:
    """The embeddings of an existing index built with the same model, by the hash of their text:
    a rebuild embeds only the chunks that are new or changed (minutes instead of half an hour)."""
    if not path.is_file():
        return {}
    db = connect(path)
    try:
        if meta(db).get("model") != model:
            return {}
        out: dict[str, list[float]] = {}
        rows = db.execute("SELECT c.title, c.text, v.embedding FROM chunks c JOIN chunks_vec v ON v.rowid = c.rowid")
        for title, text, blob in rows:
            out[_key(f"{title}\n\n{text}")] = list(struct.unpack(f"{len(blob) // 4}f", blob))
        return out
    except sqlite3.Error:
        return {}
    finally:
        db.close()


def build(
    path: Path,
    chunks: Sequence[Chunk],
    embed: Callable[[Sequence[str]], list[list[float]]],
    model: str,
    previous: dict[str, list[float]] | None = None,
) -> dict:
    """Writes a fresh index next to `path` and swaps it in, so a running API never sees half of one."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".building")
    tmp.unlink(missing_ok=True)
    started = time.monotonic()
    texts = [embedded_text(c) for c in chunks]
    known = previous or {}
    missing = [t for t in dict.fromkeys(texts) if _key(t) not in known]
    fresh = dict(zip((_key(t) for t in missing), embed(missing) if missing else [], strict=True))
    vectors = [known.get(_key(t)) or fresh[_key(t)] for t in texts]
    dim = len(vectors[0])
    db = sqlite3.connect(tmp)
    db.enable_load_extension(True)
    sqlite_vec.load(db)
    db.executescript(
        f"""
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE chunks (rowid INTEGER PRIMARY KEY, id TEXT UNIQUE, kind TEXT, title TEXT, url TEXT, text TEXT, boards TEXT NOT NULL DEFAULT '');
        CREATE VIRTUAL TABLE chunks_fts USING fts5(title, text, content='chunks', content_rowid='rowid', tokenize='porter unicode61');
        CREATE VIRTUAL TABLE chunks_vec USING vec0(embedding float[{dim}] distance_metric=cosine);
        """
    )
    for rowid, (c, v) in enumerate(zip(chunks, vectors, strict=True), start=1):
        db.execute("INSERT INTO chunks VALUES (?,?,?,?,?,?,?)", (rowid, c.id, c.kind, c.title, c.url, c.text, ",".join(c.boards)))
        db.execute("INSERT INTO chunks_fts(rowid, title, text) VALUES (?,?,?)", (rowid, c.title, c.text))
        db.execute("INSERT INTO chunks_vec(rowid, embedding) VALUES (?,?)", (rowid, _blob(v)))
    meta = {
        "model": model,
        "dim": str(dim),
        "chunks": str(len(chunks)),
        "corpus": corpus_hash(chunks),
        "built": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "seconds": f"{time.monotonic() - started:.0f}",
        "embedded": str(len(missing)),
    }
    db.executemany("INSERT INTO meta VALUES (?,?)", meta.items())
    db.commit()
    db.close()
    tmp.replace(path)
    return meta


def meta(db: sqlite3.Connection) -> dict[str, str]:
    return dict(db.execute("SELECT key, value FROM meta").fetchall())


def fts_query(question: str) -> str | None:
    """A question as an FTS5 OR-query of its words (quoted: no operator injection)."""
    words = list(dict.fromkeys(w.lower() for w in WORD.findall(question)))[:24]
    return " OR ".join(f'"{w}"' for w in words) or None


def fuse(rankings: Sequence[Sequence[int]], k: int = RRF_K) -> list[tuple[int, float]]:
    """Reciprocal rank fusion: each list votes 1/(k + rank) for each of its rows."""
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, rowid in enumerate(ranking):
            scores[rowid] = scores.get(rowid, 0.0) + 1.0 / (k + rank + 1)
    return sorted(scores.items(), key=lambda item: -item[1])


def _boards(db: sqlite3.Connection, rowids: Sequence[int]) -> dict[int, str]:
    if not rowids:
        return {}
    marks = ",".join("?" * len(rowids))
    return dict(db.execute(f"SELECT rowid, boards FROM chunks WHERE rowid IN ({marks})", list(rowids)).fetchall())


# Etapa 11.5: the active board is a boost, not a filter. The tutor answers about every topic of
# both handbooks and every board; material written for the board in question only ranks higher.
BOARD_BOOST = 1.5
OTHER_BOARD_PENALTY = 0.5


def search(
    db: sqlite3.Connection,
    question: str,
    vector: Sequence[float] | None,
    limit: int,
    board: str = "",
    weights: tuple[float, float] = (1.0, 1.0),
    *,
    board_specific: bool = False,
    section: str = "universidad",
) -> list[Hit]:
    """Hybrid search over everything (both handbooks, every board's labs and pages, the help).

    `board`: the board the question is about (the active one, or the one it names). Chunks written
    for it rank higher. `board_specific`: the question is about that board itself (its pins, its
    LED, "my board"): chunks written only for other boards then rank lower, but are never left out.
    `weights` scale the BM25 and vector votes in the fusion.

    `section` (Etapa 24.5): "colegio" searches only Colegio's chunks (ids "colegio/…"); any other
    value leaves them out, so Universidad finds exactly what it found before Colegio existed."""
    rankings: list[list[int]] = []
    distances: dict[int, float] = {}
    colegio = {r for (r,) in db.execute("SELECT rowid FROM chunks WHERE id LIKE 'colegio/%'")}
    want_colegio = section == "colegio"
    # T2c.3: one of the two texts about power, by what the course allows (colegio.lipo).
    skip = "colegio/power/%" if sections.lipo() else "colegio/lipo/%"
    hidden = {r for (r,) in db.execute("SELECT rowid FROM chunks WHERE id LIKE ?", (skip,))}

    def keep(rowid: int) -> bool:
        return (rowid in colegio) == want_colegio and rowid not in hidden

    query = fts_query(question)
    if query:
        side = "IN" if want_colegio else "NOT IN"
        rankings.append(
            [r for (r,) in db.execute(
                "SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ? "
                f"AND rowid {side} (SELECT rowid FROM chunks WHERE id LIKE 'colegio/%') "
                "AND rowid NOT IN (SELECT rowid FROM chunks WHERE id LIKE ?) "
                "ORDER BY bm25(chunks_fts, 2.0, 1.0) LIMIT ?",
                (query, skip, CANDIDATES),
            )]
        )
    else:
        rankings.append([])
    if vector is not None:
        # The vector index has no filter: ask for enough neighbours that CANDIDATES of the
        # section's own remain (all of them for Colegio's small corpus).
        total = db.execute("SELECT count(*) FROM chunks").fetchone()[0]
        k = min(total, 4096) if want_colegio else min(total, CANDIDATES + len(colegio))
        found = [(r, d) for r, d in db.execute(
            "SELECT rowid, distance FROM chunks_vec WHERE embedding MATCH ? AND k = ? ORDER BY distance",
            (_blob(vector), max(k, 1)),
        ).fetchall() if keep(r)][:CANDIDATES]
        distances = dict(found)
        rankings.append([r for (r, _) in found])
    fused = fuse_weighted(rankings, weights)
    if board:
        tags = _boards(db, [r for r, _ in fused])

        def adjust(rowid: int, score: float) -> float:
            boards = [b for b in (tags.get(rowid) or "").split(",") if b]
            if board in boards:
                return score * BOARD_BOOST
            if boards and board_specific:
                return score * OTHER_BOARD_PENALTY
            return score

        fused = sorted(((r, adjust(r, sc)) for r, sc in fused), key=lambda item: -item[1])
    hits: list[Hit] = []
    for rowid, score in fused[:limit]:
        row = db.execute("SELECT id, kind, title, url, text, boards FROM chunks WHERE rowid = ?", (rowid,)).fetchone()
        chunk = Chunk(*row[:5], tuple(b for b in row[5].split(",") if b))
        hits.append(Hit(chunk, score, distances.get(rowid)))
    return hits


def fuse_weighted(rankings: Sequence[Sequence[int]], weights: Sequence[float], k: int = RRF_K) -> list[tuple[int, float]]:
    """Reciprocal rank fusion with a weight per ranking (BM25, vectors)."""
    scores: dict[int, float] = {}
    for ranking, weight in zip(rankings, weights):
        for rank, rowid in enumerate(ranking):
            scores[rowid] = scores.get(rowid, 0.0) + weight / (k + rank + 1)
    return sorted(scores.items(), key=lambda item: -item[1])


def describe(path: Path) -> dict | None:
    if not path.is_file():
        return None
    db = connect(path)
    try:
        info = meta(db)
    finally:
        db.close()
    return {"chunks": int(info.get("chunks", 0)), "model": info.get("model"), "built": info.get("built")}

