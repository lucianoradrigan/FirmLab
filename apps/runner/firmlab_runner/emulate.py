"""Una sesión de emulación: el WebSocket de la web <-> el puente del emulador, en su contenedor.

El puente (packs/emulators/<motor>/bridge.py) corre dentro de la imagen del emulador y habla
JSON por stdin/stdout con la forma del protocolo de packages/sim-core. Aquí se agrega la versión,
se valida lo mínimo, se limita el ritmo de los eventos de pin y se corta la sesión al terminar el
tiempo o al cerrarse el WebSocket (el contenedor se mata siempre).
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from . import builds, labs, settings

PROTOCOL_VERSION = 1
FIRMWARE_URL = re.compile(r"(?:^|/)api/build/(?P<id>[a-f0-9]{16})/firmware$")
SERVER_TYPES = {"ready", "serial", "pin", "status", "i2c-log", "speed", "spi-log", "display", "device", "capabilities", "uart-config", "uart-tx"}
# Etapa 27: `timing` y `i2c` llegan al servidor de dispositivos del emulador (sim-core).
# Etapa 27.4: `device-input` llega a las piezas SPI (la tarjeta del RC522, los voltios del MCP3008).
# Línea T, T1: `pace` cambia el ritmo del emulador (0: pausa).
# C3.2: `uart-open` une un puerto con otra placa del proyecto, y `uart-rx` es lo que le llega.
# C3.3: `device` pone una pieza junto a la placa (el brazo de SYS-08, el driver de SYS-03).
CLIENT_TYPES = {"serial", "input", "reset", "timing", "i2c", "device", "device-input", "pace", "uart-open", "uart-rx"}
# Línea T, T0.1: los tipos de servidor agregados después de la 0.28, tipo -> `feature`. Una web 0.28
# corta la sesión con un tipo que no conoce: el runner solo se los pasa a la página que los anunció
# en `load`. La misma tabla está en protocol.ts, y protocol.test.ts las compara.
FEATURE_OF: dict[str, str] = {"capabilities": "caps", "uart-config": "uart", "uart-tx": "uart"}
MAX_CLIENT_MESSAGE = 8 * 1024
# Etapa 27.4: messages the page may send before `load` (its timing, sensors and parts' inputs),
# and how many. Anything else first is still a bad request.
EARLY_TYPES = {"timing", "i2c", "device", "device-input"}
MAX_EARLY_MESSAGES = 32


def engine(board: str) -> str:
    """El motor de emulación del pack de la placa (packs/boards/<id>/board.json)."""
    if not re.fullmatch(r"[a-z0-9-]{1,64}", board):
        raise labs.LabError("unknown_board")
    path = settings.REPO / "packs" / "boards" / board / "board.json"
    if not path.is_file():
        raise labs.LabError("unknown_board")
    emulator = json.loads(path.read_text(encoding="utf-8")).get("simulation", {}).get("emulator")
    if not emulator or emulator.get("engine") not in settings.ENGINES:
        raise labs.LabError("no_emulator")
    return emulator["engine"]


def firmware_for(board: str, url: str) -> tuple[str, Path]:
    """El motor y el firmware de un mensaje `load`: solo firmwares que compiló este runner."""
    match = FIRMWARE_URL.search(url)
    if not match:
        raise labs.LabError("bad_firmware_url")
    meta = builds.load(match.group("id"))
    if meta["board"] != board:
        raise labs.LabError("wrong_board")
    return engine(board), builds.firmware_path(match.group("id"))


def emulator_command(engine_id: str, firmware: Path, name: str, board: str = "") -> list[str]:
    """`docker run -i` del puente: sin red, raíz de solo lectura, cuotas y sin privilegios.

    Etapa 27: el TypeScript de sim-core va en /simcore, en solo lectura, para el servidor de
    dispositivos que el puente arranca junto al emulador; FIRMLAB_BOARD dice qué sensores lleva.
    """
    spec = settings.ENGINES[engine_id]
    bridge_dir = settings.REPO / "packs" / "emulators" / engine_id
    simcore = settings.REPO / "packages" / "sim-core" / "src"
    target = f"/fw/firmware.{spec['format']}"
    return [
        settings.DOCKER, "run", "--rm", "-i", "--name", name,
        "--network", "none",
        "--read-only", "--tmpfs", "/tmp:size=256m,exec",
        "--memory", spec["memory"], "--memory-swap", spec["memory"],
        "--cpus", settings.emulator_cpus(engine_id),
        "--pids-limit", str(settings.EMULATOR_PIDS),
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "-u", f"{settings.UID}:{settings.GID}",
        "-e", "HOME=/tmp",
        "-e", f"FIRMLAB_BOARD={board}",
        "-v", f"{bridge_dir}:/bridge:ro",
        "-v", f"{simcore}:/simcore:ro",
        "-v", f"{firmware}:{target}:ro",
        spec["image"], "python3", "/bridge/bridge.py", target,
    ]


def to_bridge(raw: str) -> bytes | None:
    """Un mensaje de la web para el puente (sin `v`), o None si no se acepta."""
    if len(raw) > MAX_CLIENT_MESSAGE:
        return None
    try:
        message = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(message, dict) or message.get("v") != PROTOCOL_VERSION:
        return None
    if message.get("type") not in CLIENT_TYPES:
        return None
    message.pop("v")
    return (json.dumps(message, separators=(",", ":")) + "\n").encode()


def features_of(load: dict) -> frozenset[str]:
    """Lo que la página anunció en su `load`; una web 0.28 no manda nada."""
    announced = load.get("features")
    return frozenset(f for f in announced if isinstance(f, str)) if isinstance(announced, list) else frozenset()


def from_bridge(line: bytes, features: frozenset[str] = frozenset()) -> dict | None:
    """Una línea del puente como mensaje del protocolo, o None si no tiene la forma esperada o es de
    un tipo que la página no anunció que entiende."""
    try:
        message = json.loads(line)
    except ValueError:
        return None
    if not isinstance(message, dict) or message.get("type") not in SERVER_TYPES:
        return None
    needs = FEATURE_OF.get(message["type"])
    if needs is not None and needs not in features:
        return None
    return {"v": PROTOCOL_VERSION, **message}


@dataclass
class PinThrottle:
    """Como mucho un evento por pin cada `interval` ms; del resto queda el último, que sale después.

    Un LED que el firmware conmuta sin retardo genera miles de cambios por segundo: la web solo
    puede dibujar ~60, y el estado final es lo que importa.
    """

    interval: float = 16.0
    last_sent: dict[str, float] = field(default_factory=dict)
    held: dict[str, dict] = field(default_factory=dict)

    def offer(self, message: dict, now: float) -> list[dict]:
        if message.get("type") != "pin":
            return [message]
        pin = str(message.get("pin"))
        if now - self.last_sent.get(pin, float("-inf")) >= self.interval:
            self.last_sent[pin] = now
            self.held.pop(pin, None)
            return [message]
        self.held[pin] = message
        return []

    def due(self, now: float) -> list[dict]:
        out = []
        for pin, message in list(self.held.items()):
            if now - self.last_sent.get(pin, float("-inf")) >= self.interval:
                self.last_sent[pin] = now
                del self.held[pin]
                out.append(message)
        return out
