"""The language model server: embeddings, streamed chat, what it has installed and where it runs.

Two APIs behind one client (settings.ASSISTANT_LLM_API):

- ``ollama``: Ollama's own HTTP API (the project's container in every LLM_BACKEND mode but
  ``native``, or an Ollama on the host). It reports its timings and whether the model sits in
  GPU memory (``/api/ps``).
- ``openai``: any OpenAI-compatible server (llama.cpp's ``llama-server``, LM Studio, vLLM…), for
  the ``native`` mode on machines where Docker cannot reach the GPU (macOS with Metal, Windows
  with AMD or Intel GPUs). It reports token counts when the server sends them.

Nothing here knows about the course: chat.py builds the messages.
"""
from __future__ import annotations

import json
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Sequence

import httpx

from .. import settings

# Qwen3-Embedding embeds queries with an instruction and documents without one.
QUERY_INSTRUCTION = "Instruct: Given a student's question about embedded systems or PCB design, retrieve the course passages that answer it\nQuery: "
KEEP_ALIVE = "30m"
NS = 1_000_000


class LlmError(RuntimeError):
    """The model server is down, or lacks a model; the text is the code the web shows."""


def _url(path: str) -> str:
    return f"{settings.ASSISTANT_LLM_URL}{path}"


def _openai() -> bool:
    return settings.ASSISTANT_LLM_API == "openai"


def _options() -> dict:
    options: dict = {"temperature": 0.2, "num_ctx": settings.ASSISTANT_NUM_CTX}
    if settings.ASSISTANT_NUM_PREDICT > 0:
        options["num_predict"] = settings.ASSISTANT_NUM_PREDICT
    return options


async def installed() -> list[str] | None:
    """Model names the server has, or None when it does not answer."""
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            if _openai():
                response = await client.get(_url("/v1/models"))
                response.raise_for_status()
                return [m["id"] for m in response.json().get("data", [])]
            response = await client.get(_url("/api/tags"))
            response.raise_for_status()
            return [m["name"] for m in response.json().get("models", [])]
    except (httpx.HTTPError, ValueError):
        return None


async def device() -> str | None:
    """Where the chat model is loaded: "gpu" (all of it in GPU memory), "partial", "cpu", or
    None when it is not loaded or the server does not say (OpenAI-compatible servers)."""
    if _openai():
        return None
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            response = await client.get(_url("/api/ps"))
            response.raise_for_status()
            for model in response.json().get("models", []):
                if model.get("name") != settings.ASSISTANT_MODEL:
                    continue
                size, vram = model.get("size") or 0, model.get("size_vram") or 0
                if not size:
                    return None
                return "gpu" if vram >= size else "partial" if vram > 0 else "cpu"
    except (httpx.HTTPError, ValueError):
        return None
    return None


def _embed_body(texts: Sequence[str], model: str) -> dict:
    if _openai():
        return {"model": model, "input": list(texts)}
    return {"model": model, "input": list(texts), "keep_alive": KEEP_ALIVE}


def _embeddings(payload: dict) -> list[list[float]]:
    if _openai():
        return [item["embedding"] for item in sorted(payload["data"], key=lambda d: d["index"])]
    return payload["embeddings"]


def embed_sync(texts: Sequence[str], model: str | None = None) -> list[list[float]]:
    """Embeddings for documents (index build): batched, blocking."""
    path = "/v1/embeddings" if _openai() else "/api/embed"
    with httpx.Client(timeout=settings.ASSISTANT_TIMEOUT) as client:
        out: list[list[float]] = []
        for start in range(0, len(texts), 32):
            response = client.post(_url(path), json=_embed_body(texts[start : start + 32], model or settings.ASSISTANT_EMBED_MODEL))
            if response.status_code != 200:
                raise LlmError("embed_failed")
            out.extend(_embeddings(response.json()))
        return out


# The same question asked again (a retry, a student and the eval) skips the embedding call.
_query_cache: OrderedDict[str, list[float]] = OrderedDict()
QUERY_CACHE_SIZE = 256


async def embed_query(text: str) -> list[float]:
    key = f"{settings.ASSISTANT_EMBED_MODEL}\n{text}"
    if key in _query_cache:
        _query_cache.move_to_end(key)
        return _query_cache[key]
    path = "/v1/embeddings" if _openai() else "/api/embed"
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(_url(path), json=_embed_body([QUERY_INSTRUCTION + text], settings.ASSISTANT_EMBED_MODEL))
    except httpx.HTTPError as e:
        raise LlmError("llm_offline") from e
    if response.status_code != 200:
        raise LlmError("embed_failed")
    vector = _embeddings(response.json())[0]
    _query_cache[key] = vector
    if len(_query_cache) > QUERY_CACHE_SIZE:
        _query_cache.popitem(last=False)
    return vector


def _ollama_stats(part: dict, stats: dict) -> None:
    """Ollama's own timings, from the last streamed message (nanoseconds → ms)."""
    for key, out in (("load_duration", "loadMs"), ("prompt_eval_duration", "promptMs"), ("eval_duration", "generateMs")):
        if part.get(key) is not None:
            stats[out] = round(part[key] / NS)
    for key, out in (("prompt_eval_count", "promptTokens"), ("eval_count", "tokens")):
        if part.get(key) is not None:
            stats[out] = part[key]


async def chat(messages: list[dict], stats: dict | None = None) -> AsyncIterator[str]:
    """The answer, piece by piece. Thinking is off: the student waits for the answer, not the
    reasoning. `stats`, when given, receives token counts and timings as the server reports them."""
    stats = stats if stats is not None else {}
    started = time.monotonic()
    if _openai():
        path = "/v1/chat/completions"
        body: dict = {
            "model": settings.ASSISTANT_MODEL,
            "messages": messages,
            "stream": True,
            "stream_options": {"include_usage": True},
            "temperature": 0.2,
        }
        if settings.ASSISTANT_NUM_PREDICT > 0:
            body["max_tokens"] = settings.ASSISTANT_NUM_PREDICT
    else:
        path = "/api/chat"
        body = {
            "model": settings.ASSISTANT_MODEL,
            "messages": messages,
            "stream": True,
            "think": False,
            "keep_alive": KEEP_ALIVE,
            "options": _options(),
        }
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.ASSISTANT_TIMEOUT, connect=5)) as client:
            async with client.stream("POST", _url(path), json=body) as response:
                if response.status_code != 200:
                    raise LlmError("chat_failed")
                async for line in response.aiter_lines():
                    if not line:
                        continue
                    if _openai():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            return
                        part = json.loads(data)
                        if part.get("usage"):
                            stats["promptTokens"] = part["usage"].get("prompt_tokens")
                            stats["tokens"] = part["usage"].get("completion_tokens")
                        choices = part.get("choices") or []
                        piece = (choices[0].get("delta") or {}).get("content") or "" if choices else ""
                    else:
                        part = json.loads(line)
                        if part.get("error"):
                            raise LlmError("chat_failed")
                        piece = part.get("message", {}).get("content", "")
                        if part.get("done"):
                            _ollama_stats(part, stats)
                    if piece:
                        stats.setdefault("firstTokenMs", round((time.monotonic() - started) * 1000))
                        yield piece
                    if not _openai() and part.get("done"):
                        return
    except httpx.TimeoutException as e:
        raise LlmError("timeout") from e
    except httpx.HTTPError as e:
        raise LlmError("llm_offline") from e


async def warm_up() -> bool:
    """Loads the chat and embedding models before the first student asks (at API start-up), so
    the first answer does not pay the load. False when the server or a model is missing."""
    have = await installed()
    if not have or settings.ASSISTANT_MODEL not in have:
        return False
    try:
        await embed_query("warm-up")
        stream = chat([{"role": "user", "content": "ok"}], {})
        async for _ in stream:
            break
        await stream.aclose()
    except LlmError:
        return False
    return True
