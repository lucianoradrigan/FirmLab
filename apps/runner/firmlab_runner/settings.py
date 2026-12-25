"""Dónde están las cosas y cuánto puede usar cada trabajo.

El runner lanza contenedores hermanos con el Docker del host, así que las rutas que pasa a
`docker run -v` son rutas del HOST. En compose el repo se monta en el runner en la misma ruta
que tiene en el host (REPO_HOST), y así una sola ruta sirve para los dos lados.
"""
from __future__ import annotations

import os
from pathlib import Path

from .env import setting

REPO = Path(setting("REPO", str(Path(__file__).resolve().parents[3])))
JOBS = Path(setting("JOBS", str(REPO / ".cache" / "runner" / "jobs")))
DOCKER = os.environ.get("DOCKER", "docker")
# Los contenedores de los trabajos corren con el UID del usuario, como el resto del repo.
UID = int(os.environ.get("RUNNER_UID", os.getuid()))
GID = int(os.environ.get("RUNNER_GID", os.getgid()))

BUILD_IMAGE = os.environ.get("RUNNER_BUILD_IMAGE", "firmlab/build-worker:dev")
# Etapa 17.5: wasi-sdk, para los labs de sensores de la ESP32 que corren como WebAssembly.
WASM_IMAGE = os.environ.get("RUNNER_WASM_IMAGE", "firmlab/wasm-worker:dev")
WASM_MEMORY = "1g"
# Motor del pack de la placa (simulation.emulator.engine) -> imagen y memoria del contenedor.
ENGINES = {
    "qemu-esp32s3": {"image": os.environ.get("RUNNER_QEMU_IMAGE", "firmlab/emulator-qemu-edu:dev"), "memory": "768m", "cpus": 1, "format": "bin"},
    "renode-stm32g474": {"image": os.environ.get("RUNNER_RENODE_IMAGE", "firmlab/emulator-renode:dev"), "memory": "1g", "cpus": 2, "format": "elf"},
}

# Lo que manda el alumno: pocos archivos de texto, chicos.
MAX_FILES = 8
#: Etapa 20.4: un proyecto generado trae su programa, sus pines y los drivers de sus sensores.
MAX_PROJECT_FILES = 16
MAX_FILE_BYTES = 128 * 1024
MAX_TOTAL_BYTES = 256 * 1024


def emulator_cpus(engine_id: str) -> str:
    """`--cpus` de un emulador. Docker rechaza pedir más de las que hay."""
    return EMULATOR_CPUS or str(min(int(ENGINES[engine_id]["cpus"]), os.cpu_count() or 1))


# Compilación: tiempo, memoria, CPU y procesos por trabajo; cuántas a la vez.
BUILD_TIMEOUT = int(os.environ.get("RUNNER_BUILD_TIMEOUT", 300))
BUILD_MEMORY = "3g"
BUILD_CPUS = os.environ.get("RUNNER_BUILD_CPUS", "2")
BUILD_PIDS = 512
BUILD_SLOTS = int(os.environ.get("RUNNER_BUILD_SLOTS", 2))
# Compilaciones que pueden esperar turno; las demás reciben 429 "build_busy" (un curso entero
# compilando a la vez no debe acumular minutos de cola invisibles).
BUILD_QUEUE = int(os.environ.get("RUNNER_BUILD_QUEUE", 12))
# Emulación: sesiones a la vez y duración máxima de cada una.
EMULATOR_SLOTS = int(os.environ.get("RUNNER_EMULATOR_SLOTS", 4))
EMULATOR_MAX_SECONDS = int(os.environ.get("RUNNER_EMULATOR_MAX_SECONDS", 15 * 60))
# C3.9: vacío, cada emulador usa las suyas (ENGINES): Renode reparte el trabajo en dos hilos, y con una CPU
# no llega al tiempo real. Los presets de servidor fijan 1 por cupo.
EMULATOR_CPUS = os.environ.get("RUNNER_EMULATOR_CPUS", "")
EMULATOR_PIDS = 128
# Firmwares compilados: se guardan una hora (para emular y descargar) y como mucho estos.
KEEP_SECONDS = 3600
KEEP_JOBS = 50
LOG_LIMIT = 24 * 1024

# Etapa 12.6: a WebSocket skips CORS, so a page on any site could open /api/emulate and use the
# emulator slots. Accepted: no Origin (not a browser), the same host, a loopback guide (the
# launcher's, or the dev server), and these (comma-separated, e.g. https://guide.example.edu).
ALLOWED_ORIGINS = frozenset(o.strip().rstrip("/") for o in os.environ.get("RUNNER_ALLOWED_ORIGINS", "").split(",") if o.strip())
