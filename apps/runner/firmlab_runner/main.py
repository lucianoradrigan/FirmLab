"""FirmLab runner. Run: uvicorn firmlab_runner.main:app (make web / make runner).

    GET  /api/runner/health                   Docker y las imágenes que hacen falta
    GET  /api/build/labs                      labs compilables (placa, id, título, archivos)
    GET  /api/build/labs/{board}/{lab}        el código original del lab, para editarlo
    POST /api/build                           compila {board, lab, files} y devuelve el registro
    GET  /api/build/{id}/firmware             el firmware compilado (para emular o grabar)
    WS   /api/emulate                         protocolo de packages/sim-core (src/protocol.ts)

Cada compilación y cada sesión de emulación es un contenedor desechable, sin red y con cuotas
(docs/emulacion.md). Este servicio es el único que usa el Docker del host.
"""
from __future__ import annotations

import asyncio
import json
import secrets
import time
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, StringConstraints

from . import builds, emulate, labs, settings

app = FastAPI(
    title="FirmLab runner", version="0.1.0", docs_url="/api/runner/docs", openapi_url="/api/runner/openapi.json"
)

_build_slot = asyncio.Semaphore(settings.BUILD_SLOTS)
_build_waiting = 0
_sessions = 0


def _fail(e: labs.LabError) -> HTTPException:
    return HTTPException(status_code=404 if str(e) in ("not_found", "unknown_lab") else 422, detail=str(e))


async def _docker(*args: str) -> tuple[int, str]:
    try:
        proc = await asyncio.create_subprocess_exec(
            settings.DOCKER, *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL
        )
    except FileNotFoundError:
        return 127, ""
    out, _ = await proc.communicate()
    return proc.returncode or 0, out.decode().strip()


@app.get("/api/runner/health")
async def health() -> dict:
    code, version = await _docker("version", "--format", "{{.Server.Version}}")
    images = {}
    for image in [settings.BUILD_IMAGE, *(e["image"] for e in settings.ENGINES.values())]:
        images[image] = (await _docker("image", "inspect", "--format", "{{.Id}}", image))[0] == 0
    # Etapa 17.5: la imagen de wasi-sdk se informa aparte y no cuenta para "ok": sin ella solo
    # los labs SEN-0x editados no compilan (corren sus .wasm de referencia, como en Lite).
    wasm = code == 0 and (await _docker("image", "inspect", "--format", "{{.Id}}", settings.WASM_IMAGE))[0] == 0
    return {
        "ok": code == 0 and all(images.values()),
        "docker": version if code == 0 else None,
        "images": images,
        "wasm": wasm,
    }


@app.get("/api/build/labs")
def lab_list() -> dict:
    return {
        "labs": [
            {"board": lab.board, "id": lab.id, "title": lab.title, "format": lab.format, "files": sorted(lab.files)}
            for lab in labs.catalogue()
        ]
    }


@app.get("/api/build/labs/{board}/{lab_id}")
def lab_source(board: str, lab_id: str) -> dict:
    try:
        lab = labs.find(board, lab_id)
    except labs.LabError as e:
        raise _fail(e) from e
    return {"board": lab.board, "id": lab.id, "title": lab.title, "format": lab.format, "files": lab.files}


Name = Annotated[str, StringConstraints(min_length=1, max_length=64)]


class BuildRequest(BaseModel):
    board: Name
    lab: Name
    files: dict[str, str] = Field(max_length=settings.MAX_PROJECT_FILES)
    #: Etapa 27: el formato que se quiere cuando un lab tiene dos (SEN-0x: "wasm" o "bin" para QEMU).
    format: Literal["bin", "elf", "hex", "wasm"] | None = None


@app.post("/api/build")
async def build(request: BuildRequest) -> dict:
    global _build_waiting
    if _build_slot.locked() and _build_waiting >= settings.BUILD_QUEUE:
        raise HTTPException(status_code=429, detail="build_busy")
    _build_waiting += 1
    try:
        await _build_slot.acquire()
    finally:
        _build_waiting -= 1
    try:
        return await builds.build(request.board, request.lab, request.files, request.format)
    except labs.LabError as e:
        raise _fail(e) from e
    finally:
        _build_slot.release()


@app.get("/api/build/{job_id}/firmware")
def firmware(job_id: str) -> FileResponse:
    try:
        path = builds.firmware_path(job_id)
        meta = builds.load(job_id)
    except labs.LabError as e:
        raise _fail(e) from e
    return FileResponse(path, filename=f"{meta['lab']}-{job_id}.{meta['format']}", media_type="application/octet-stream")


async def _error(ws: WebSocket, reason: str) -> None:
    await ws.send_text(json.dumps({"v": emulate.PROTOCOL_VERSION, "type": "status", "state": "error", "reason": reason}))
    await ws.close()


async def _end_session(name: str, proc: asyncio.subprocess.Process) -> None:
    global _sessions
    try:
        await _docker("kill", name)
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    finally:
        _sessions -= 1


def origin_allowed(origin: str | None, host: str | None) -> bool:
    """Whether a browser page at `origin` may open the emulator (see settings.ALLOWED_ORIGINS)."""
    if origin is None:
        return True
    parsed = urlsplit(origin)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    if origin.rstrip("/") in settings.ALLOWED_ORIGINS:
        return True
    if parsed.hostname in ("127.0.0.1", "localhost", "::1"):
        return True
    return host is not None and parsed.netloc.lower() == host.lower()


@app.websocket("/api/emulate")
async def emulate_ws(ws: WebSocket) -> None:
    global _sessions
    if not origin_allowed(ws.headers.get("origin"), ws.headers.get("host")):
        await ws.close(code=1008)  # policy violation, before accepting
        return
    await ws.accept()
    if _sessions >= settings.EMULATOR_SLOTS:
        await _error(ws, "busy")
        return
    # Etapa 27.4: the page sends what it keeps between runs (the sensors' timing, a card on the
    # RC522) before `load`; those go to the bridge as soon as it starts, in the order they came.
    early: list[bytes] = []
    try:
        while True:
            raw = await asyncio.wait_for(ws.receive_text(), 30)
            first = json.loads(raw)
            if not isinstance(first, dict) or first.get("type") not in emulate.EARLY_TYPES or len(early) >= emulate.MAX_EARLY_MESSAGES:
                break
            data = emulate.to_bridge(raw)
            if data is None:
                break
            early.append(data)
    except (TimeoutError, ValueError, WebSocketDisconnect):
        await _error(ws, "bad_request")
        return
    if not isinstance(first, dict) or first.get("v") != emulate.PROTOCOL_VERSION or first.get("type") != "load":
        await _error(ws, "bad_request")
        return
    try:
        engine_id, path = emulate.firmware_for(str(first.get("board", "")), str(first.get("url", "")))
    except labs.LabError as e:
        await _error(ws, str(e))
        return

    features = emulate.features_of(first)
    _sessions += 1
    name = f"eia-emu-{secrets.token_hex(6)}"
    proc = await asyncio.create_subprocess_exec(
        *emulate.emulator_command(engine_id, path, name, str(first.get("board", ""))),
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        limit=1 << 20,
    )
    assert proc.stdin and proc.stdout
    for data in early:
        proc.stdin.write(data)
    throttle = emulate.PinThrottle()
    started = time.monotonic()
    now = lambda: (time.monotonic() - started) * 1000  # noqa: E731

    async def bridge_to_web() -> None:
        assert proc.stdout
        while line := await proc.stdout.readline():
            message = emulate.from_bridge(line, features)
            if message is not None:
                for out in throttle.offer(message, now()):
                    await ws.send_text(json.dumps(out, separators=(",", ":")))
        await ws.send_text(json.dumps({"v": 1, "type": "status", "state": "halted", "reason": "emulator_exited"}))

    async def web_to_bridge() -> None:
        assert proc.stdin
        while True:
            data = emulate.to_bridge(await ws.receive_text())
            if data is not None:
                proc.stdin.write(data)
                await proc.stdin.drain()

    async def flush_held() -> None:
        while True:
            await asyncio.sleep(throttle.interval / 1000)
            for out in throttle.due(now()):
                await ws.send_text(json.dumps(out, separators=(",", ":")))

    tasks = [asyncio.create_task(t()) for t in (bridge_to_web, web_to_bridge, flush_held)]
    try:
        done, _ = await asyncio.wait(tasks, timeout=settings.EMULATOR_MAX_SECONDS, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.exception()  # WebSocketDisconnect y similares: la sesión simplemente termina
        if not done:
            await _error(ws, "time_limit")
    except Exception:  # noqa: BLE001 - la sesión termina igual; el contenedor se mata abajo
        pass
    finally:
        for task in tasks:
            task.cancel()
        # Shielded: if this handler is cancelled (the server stops, or a test client closes), the
        # container is still killed and the slot still freed; otherwise both would leak.
        await asyncio.shield(_end_session(name, proc))
        try:
            await ws.close()
        except RuntimeError:
            pass
