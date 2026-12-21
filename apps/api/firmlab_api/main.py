"""FirmLab API. Run: uvicorn firmlab_api.main:app (make api, in the kicad-worker image).

Every route is under /api; the web guide works without it and says what needs it.
"""
from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from typing import Annotated
from urllib.parse import quote

from fastapi import FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from . import colegio, kicad_check, settings, user_parts
from .assistant import chat as assistant_chat
from .boards import store as boards
from .assistant import llm, store
from .assistant import answer_line
from .parts import index, kicad_lib

# The assistant logs one line of timings per answer (no question text): INFO goes to stderr.
logging.getLogger("firmlab_api").setLevel(logging.INFO)
if not logging.getLogger().handlers:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

_background: set[asyncio.Task] = set()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Load the models in the background: the API answers at once, the first question does not wait.
    if settings.ASSISTANT_WARM_UP:
        task = asyncio.create_task(llm.warm_up())
        _background.add(task)
        task.add_done_callback(_background.discard)
    yield


app = FastAPI(
    title="FirmLab API", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json", lifespan=lifespan
)

# KiCad runs are CPU-heavy: one at a time per kind, the rest wait their turn.
_check_slot = asyncio.Semaphore(1)
_part_slot = asyncio.Semaphore(2)


def _fail(e: ValueError) -> HTTPException:
    status = 404 if str(e) == "not_found" else 422
    return HTTPException(status_code=status, detail=str(e))


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "kicad": kicad_check.kicad_version()}


@app.post("/api/kicad/check")
async def check(file: Annotated[UploadFile, File(description="The KiCad project as a .zip")]) -> dict:
    data = await file.read(settings.MAX_UPLOAD + 1)
    async with _check_slot:
        try:
            return await asyncio.to_thread(kicad_check.check_archive, data)
        except kicad_check.ProjectError as e:
            raise _fail(e) from e


@app.get("/api/parts/search")
async def search(q: Annotated[str, Query(min_length=1, max_length=80)]) -> dict:
    result = await asyncio.to_thread(index.search, q)
    result["links"] = [{"source": "snapeda", "url": f"https://www.snapeda.com/search/?q={quote(q)}"}]
    return result


@app.get("/api/parts/symbol/{lib}/{name}")
async def symbol(lib: str, name: str) -> dict:
    try:
        return await asyncio.to_thread(kicad_lib.symbol_details, lib, name)
    except kicad_lib.PartError as e:
        raise _fail(e) from e


def _svg(text: str) -> Response:
    # Rendered by KiCad from its own libraries; still served inert (no scripts, own origin only).
    return Response(text, media_type="image/svg+xml", headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


@app.get("/api/parts/symbol/{lib}/{name}/svg")
async def symbol_svg(lib: str, name: str) -> Response:
    async with _part_slot:
        try:
            return _svg(await asyncio.to_thread(kicad_lib.symbol_svg, lib, name))
        except kicad_lib.PartError as e:
            raise _fail(e) from e


@app.get("/api/parts/footprint/{lib}/{name}")
async def footprint(lib: str, name: str) -> dict:
    try:
        return await asyncio.to_thread(kicad_lib.footprint_details, lib, name)
    except kicad_lib.PartError as e:
        raise _fail(e) from e


@app.get("/api/parts/footprint/{lib}/{name}/svg")
async def footprint_svg(lib: str, name: str) -> Response:
    async with _part_slot:
        try:
            return _svg(await asyncio.to_thread(kicad_lib.footprint_svg, lib, name))
        except kicad_lib.PartError as e:
            raise _fail(e) from e


@app.get("/api/parts/footprint/{lib}/{name}/glb")
async def footprint_glb(lib: str, name: str) -> Response:
    async with _part_slot:
        try:
            data = await asyncio.to_thread(kicad_lib.footprint_glb, lib, name)
        except kicad_lib.PartError as e:
            raise _fail(e) from e
    return Response(data, media_type="model/gltf-binary", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/parts/component/{component_id}")
def component(component_id: str) -> dict:
    try:
        return kicad_lib.component(component_id)
    except kicad_lib.PartError as e:
        raise _fail(e) from e


@app.get("/api/parts/component/{component_id}/symbol/svg")
async def component_symbol_svg(component_id: str) -> Response:
    async with _part_slot:
        try:
            comp = kicad_lib.component(component_id)
            block = kicad_lib.generated_symbol(comp)
            return _svg(await asyncio.to_thread(kicad_lib.symbol_svg_of, block, comp["mpn"]))
        except kicad_lib.PartError as e:
            raise _fail(e) from e


class LibRef(BaseModel):
    lib: str = Field(max_length=80)
    name: str = Field(max_length=120)


class SymbolChoice(BaseModel):
    lib: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, max_length=120)
    component: str | None = Field(default=None, max_length=80)


class AddToProject(BaseModel):
    symbol: SymbolChoice
    footprint: LibRef
    nickname: str = Field(default="project", max_length=40)


@app.post("/api/parts/project-library")
async def project_library(body: AddToProject) -> Response:
    symbol = {"component": body.symbol.component} if body.symbol.component else {"lib": body.symbol.lib or "", "name": body.symbol.name or ""}
    try:
        data = await asyncio.to_thread(kicad_lib.project_library, symbol, body.footprint.model_dump(), body.nickname)
    except kicad_lib.PartError as e:
        raise _fail(e) from e
    return Response(data, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{body.nickname}-library.zip"'})


# ---------------------------------------------------------------- assistant (Etapa 7)
# Answers at a time: one by default (a local model on CPU uses the whole machine); a server with a
# GPU can take more (ASSISTANT_SLOTS, with OLLAMA_NUM_PARALLEL; presets in infra/presets). A few
# more wait in line, first come first served, and are told their place (Etapa 12.6); past
# ASSISTANT_QUEUE the answer is "busy" at once instead of a long silent wait.
_line = answer_line.Line(slots=settings.ASSISTANT_SLOTS, queue=settings.ASSISTANT_QUEUE)


@app.get("/api/assistant/health")
async def assistant_health() -> dict:
    models = await llm.installed()
    index_info = await asyncio.to_thread(store.describe, settings.ASSISTANT_INDEX)
    have = set(models or [])
    chat_ok = settings.ASSISTANT_MODEL in have
    embed_ok = settings.ASSISTANT_EMBED_MODEL in have
    index_ok = index_info is not None and index_info["model"] == settings.ASSISTANT_EMBED_MODEL
    return {
        "enabled": models is not None and chat_ok and embed_ok and index_ok,
        "llm": models is not None,
        "model": settings.ASSISTANT_MODEL,
        "embedModel": settings.ASSISTANT_EMBED_MODEL,
        "missing": [m for m, ok in ((settings.ASSISTANT_MODEL, chat_ok), (settings.ASSISTANT_EMBED_MODEL, embed_ok)) if not ok]
        if models is not None
        else [],
        "index": index_info,
        # Etapa 11.10: which backend mode, which API, and where the model is loaded (gpu, partial,
        # cpu, or null when not loaded or unknown), so a slow answer is explainable.
        "backend": settings.LLM_BACKEND,
        "api": settings.ASSISTANT_LLM_API,
        "device": await llm.device() if models is not None else None,
    }


@app.post("/api/assistant/chat")
async def assistant_answer(request: assistant_chat.ChatRequest) -> StreamingResponse:
    ticket = _line.join()
    if ticket is None:
        raise HTTPException(status_code=429, detail="busy")

    async def events():
        try:
            async for position in _line.wait(ticket):
                yield assistant_chat.sse("queued", {"position": position})
            async for event in assistant_chat.answer(request):
                yield event
        finally:
            await _line.leave(ticket)  # answered, failed, or the student left while waiting

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.exception_handler(ValueError)
async def value_error(_request, exc: ValueError) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


# --------------------------------------------------------------------- boards (Etapa 9)
_board_slot = asyncio.Semaphore(1)
# A file of a kit is shown, never run: SVGs open without scripts, nothing is sniffed.
_FILE_HEADERS = {
    "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
}
_KIT_STATUS = {"not_found": 404, "id_taken": 409}


def _editor(groups: str | None) -> None:
    if not boards.editors_allow(groups):
        raise HTTPException(status_code=403, detail="boards_read_only")


@app.get("/api/colegio")
async def colegio_info(x_auth_request_groups: Annotated[str | None, Header()] = None) -> dict:
    """Etapa 24.4: the section fixed for the course, and whether this person is a teacher."""
    return colegio.info(x_auth_request_groups)


@app.get("/api/boards")
async def list_boards(x_auth_request_groups: Annotated[str | None, Header()] = None) -> dict:
    return {"boards": await asyncio.to_thread(boards.list_all), "canEdit": boards.editors_allow(x_auth_request_groups)}


@app.post("/api/boards", status_code=201)
async def add_board(
    file: Annotated[UploadFile, File(description="The board kit as a .zip (docs/board-kit.md)")],
    x_auth_request_groups: Annotated[str | None, Header()] = None,
):
    _editor(x_auth_request_groups)
    data = await file.read(boards.MAX_UPLOAD + 1)
    async with _board_slot:
        try:
            files = await asyncio.to_thread(boards.unpack, data)
            taken = boards.pack_ids() | {b["id"] for b in await asyncio.to_thread(boards.list_all)}
            report, extra = await asyncio.to_thread(boards.check, files, taken)
            issues = [i.as_dict() for i in [*extra, *report.issues]]
            if issues:
                return JSONResponse({"detail": "invalid_kit", "issues": issues}, status_code=422)
            return await asyncio.to_thread(boards.save, files, report)
        except boards.KitError as e:
            raise HTTPException(status_code=_KIT_STATUS.get(str(e), 422), detail=str(e)) from e


@app.get("/api/boards/{board_id}")
async def get_board(board_id: str) -> dict:
    try:
        return await asyncio.to_thread(boards.read, board_id)
    except boards.KitError as e:
        raise HTTPException(status_code=_KIT_STATUS.get(str(e), 422), detail=str(e)) from e


@app.get("/api/boards/{board_id}/files/{path:path}")
async def board_file(board_id: str, path: str) -> FileResponse:
    try:
        target = await asyncio.to_thread(boards.file_path, board_id, path)
    except boards.KitError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    return FileResponse(target, headers=_FILE_HEADERS)


@app.delete("/api/boards/{board_id}", status_code=204)
async def delete_board(board_id: str, x_auth_request_groups: Annotated[str | None, Header()] = None) -> Response:
    _editor(x_auth_request_groups)
    try:
        await asyncio.to_thread(boards.delete, board_id)
    except boards.KitError as e:
        raise HTTPException(status_code=_KIT_STATUS.get(str(e), 422), detail=str(e)) from e
    return Response(status_code=204)


# --------------------------------------------------------------------- user parts
_part_slot = asyncio.Semaphore(1)


@app.get("/api/user-parts")
async def list_user_parts(x_auth_request_groups: Annotated[str | None, Header()] = None) -> dict:
    """The parts added from the platform (#/parts/new), and whether this person may add them."""
    return {"parts": await asyncio.to_thread(user_parts.list_all), "canEdit": boards.editors_allow(x_auth_request_groups)}


@app.post("/api/user-parts", status_code=201)
async def add_user_part(request: Request, x_auth_request_groups: Annotated[str | None, Header()] = None):
    _editor(x_auth_request_groups)
    body = await request.body()
    if len(body) > user_parts.MAX_BYTES:
        raise HTTPException(status_code=413, detail="too_large")
    try:
        part = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        raise HTTPException(status_code=422, detail="not_json") from e
    async with _part_slot:
        issues = await asyncio.to_thread(user_parts.check, part, await asyncio.to_thread(user_parts.taken))
        if issues:
            return JSONResponse({"detail": "invalid_part", "issues": issues}, status_code=422)
        try:
            return await asyncio.to_thread(user_parts.save, part)
        except FileExistsError as e:
            raise HTTPException(status_code=409, detail="id_taken") from e


@app.delete("/api/user-parts/{part_id}", status_code=204)
async def delete_user_part(part_id: str, x_auth_request_groups: Annotated[str | None, Header()] = None) -> Response:
    _editor(x_auth_request_groups)
    if not await asyncio.to_thread(user_parts.delete, part_id):
        raise HTTPException(status_code=404, detail="not_found")
    return Response(status_code=204)
