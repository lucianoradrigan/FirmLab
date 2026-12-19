"""Compilar el código del alumno en un contenedor desechable y guardar el firmware un rato."""
from __future__ import annotations

import asyncio
import json
import re
import secrets
import shutil
import time
from pathlib import Path

from . import labs, settings

JOB_ID = re.compile(r"^[a-f0-9]{16}$")


def job_dir(job_id: str) -> Path:
    if not JOB_ID.match(job_id):
        raise labs.LabError("not_found")
    return settings.JOBS / job_id


def cleanup(now: float | None = None) -> None:
    """Borra los trabajos de más de una hora, y los más viejos si hay demasiados."""
    if not settings.JOBS.is_dir():
        return
    now = now or time.time()
    jobs = sorted((p for p in settings.JOBS.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime)
    for i, job in enumerate(jobs):
        if now - job.stat().st_mtime > settings.KEEP_SECONDS or len(jobs) - i > settings.KEEP_JOBS:
            shutil.rmtree(job, ignore_errors=True)


def load(job_id: str) -> dict:
    """Lo que se guardó de un trabajo terminado (placa, lab, formato y si compiló)."""
    meta = job_dir(job_id) / "meta.json"
    if not meta.is_file():
        raise labs.LabError("not_found")
    return json.loads(meta.read_text(encoding="utf-8"))


def firmware_path(job_id: str) -> Path:
    meta = load(job_id)
    path = job_dir(job_id) / f"firmware.{meta['format']}"
    if not meta.get("ok") or not path.is_file():
        raise labs.LabError("not_found")
    return path


async def run(command: list[str], timeout: float, name: str) -> tuple[int | None, str]:
    """Corre un `docker run`; si se pasa del tiempo, mata el contenedor (no solo el cliente)."""
    proc = await asyncio.create_subprocess_exec(
        *command, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
    )
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
        return proc.returncode, out.decode(errors="replace")
    except TimeoutError:
        kill = await asyncio.create_subprocess_exec(
            settings.DOCKER, "kill", name,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        await kill.wait()
        proc.kill()
        await proc.wait()
        return None, ""


async def build(board: str, lab_id: str, files: dict[str, str], fmt: str | None = None) -> dict:
    lab = labs.find(board, lab_id, fmt)
    labs.check_files(lab, files)
    cleanup()
    job_id = secrets.token_hex(8)
    job = settings.JOBS / job_id
    work = job / "work"
    project = await asyncio.to_thread(labs.prepare, lab, files, work)
    name = f"eia-build-{job_id}"
    started = time.monotonic()
    code, log = await run(labs.build_command(lab, work, project, name), settings.BUILD_TIMEOUT, name)
    ms = round((time.monotonic() - started) * 1000)
    produced = labs.artifact(lab, project)
    ok = code == 0 and produced.is_file()
    if ok:
        shutil.copy2(produced, job / f"firmware.{lab.format}")
    # El árbol de trabajo pesa decenas de MB y ya no hace falta: queda el firmware y el registro.
    await asyncio.to_thread(shutil.rmtree, work, True)
    result = {
        "id": job_id,
        "board": board,
        "lab": lab_id,
        "format": lab.format,
        "ok": ok,
        "timedOut": code is None,
        "ms": ms,
        "log": log[-settings.LOG_LIMIT:],
        "diagnostics": labs.diagnostics(lab, log),
        "firmware": f"api/build/{job_id}/firmware" if ok else None,
    }
    meta = {k: result[k] for k in ("id", "board", "lab", "format", "ok")}
    (job / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return result
