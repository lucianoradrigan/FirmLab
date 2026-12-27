"""The battery labs' programs next to their simulated plant, with their faults: what the charger does before the
program speaks, without its bus and with the program hung. A real chip starts charging by itself; the board must not let it."""
import json
from pathlib import Path

import pytest

from .test_api import _collect, _emulate, _serial, _states, client, docker

BOARD = "esp32-s3-devkitc1"
FIRMWARE = Path(__file__).resolve().parents[3] / "packs/firmware"
CELL_A = 1.625  # NCR18650B: 0.5C at most
FAST = {"SDA": "8", "SCL": "9", "CHG_ON": "4"}
PROGRAMS = {
    "POT-05": (FIRMWARE / "esp32-arduino/labs/POT-05/src/main.cpp", "fast-node", FAST, {"charger": 3, "soc": 30}),
    "POT-10": (FIRMWARE / "esp32-arduino/labs/POT-10/src/main.cpp", "fast-node", {**FAST, "LOAD_ON": "10"}, {"charger": 3, "soc": 30, "gauge": 1, "load": 600}),
    "fast": (FIRMWARE / "power/fast/esp32-arduino/main.cpp", "fast-node", FAST, {"charger": 3, "soc": 30}),
}


def _start(ws, name, options=None, patch=None):
    path, model, pins, base = PROGRAMS[name]
    source = path.read_text(encoding="utf-8")
    if patch:
        assert source.count(patch[0]) == 1, patch[0]
        source = source.replace(*patch)
    build = client.post("/api/build", json={"board": BOARD, "lab": "PROYECTO", "files": {"main.cpp": source}}).json()
    assert build["ok"], build["log"][-2000:]
    ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": model, "pins": pins, "options": {**base, **(options or {})}}))
    ws.send_text(json.dumps({"v": 1, "type": "load", "board": BOARD, "format": "bin", "url": build["firmware"]}))
    assert ws.receive_json()["type"] == "ready"


def _knob(ws, **values):
    ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "system", "values": values}))


def _amps(seen):
    return [s["amps"] for s in _states(seen)]


@docker
@pytest.mark.parametrize("name", ["POT-05", "POT-10", "fast"])
def test_without_its_bus_it_does_not_charge_and_the_current_never_passes_the_cell(name: str):
    with _emulate() as ws:
        _start(ws, name, {"bus": 0})
        seen = _collect(ws, lambda s: _serial(s).count("no contesta, carga apagada") >= 2, limit=900)
        assert max(_amps(seen)) == 0
        _knob(ws, bus=1)  # the wire comes back: limits first, charge after
        seen = _collect(ws, lambda s: any(a > 1.5 for a in _amps(s)), limit=900)
        assert "limites comprobados, carga permitida" in _serial(seen)
        assert max(_amps(seen)) <= CELL_A
        _knob(ws, bus=0)
        seen = _collect(ws, lambda s: "tres lecturas sin respuesta" in _serial(s) and _amps(s)[-1:] == [0], limit=900)
        assert max(_amps(seen)) <= CELL_A
        seen = _collect(ws, lambda s: "no contesta, carga apagada" in _serial(s), limit=900)
        assert max(_amps(seen), default=0) == 0


@docker
def test_hung_before_it_configures_anything_it_does_not_charge():
    with _emulate() as ws:
        _start(ws, "POT-05", {"charger": 2}, ("void setup() {", "void setup() {\n  Serial.begin(115200);\n  Serial.println(\"colgado\");\n  while (true) delay(10);"))
        seen = _collect(ws, lambda s: "colgado" in _serial(s) and len(s) > 60, limit=900)
        assert max(_amps(seen)) == 0


@docker
def test_hung_while_it_charges_the_charge_stops_and_the_board_restarts():
    hang = "void loop() {\n  if (millis() > 6000) {\n    volatile int x = 0;\n    while (true) x = x + 1;\n  }"
    with _emulate() as ws:
        _start(ws, "POT-05", None, ("void loop() {", hang))
        _collect(ws, lambda s: any(a > 1.5 for a in _amps(s)), limit=900)
        seen = _collect(ws, lambda s: "rst:" in _serial(s), limit=1200)
        assert _amps(seen)[-1] == 0
