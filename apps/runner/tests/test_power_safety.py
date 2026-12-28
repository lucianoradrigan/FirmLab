"""The battery labs' programs next to their simulated plant, with their faults: what the charger does before the
program speaks, without its bus and with the program hung. A real chip starts charging by itself; the board must not let it."""
import json
from pathlib import Path

import pytest

from .test_api import ENCODER_PINS, _collect, _emulate, _serial, _states, client, docker

BOARD = "esp32-s3-devkitc1"
FIRMWARE = Path(__file__).resolve().parents[3] / "packs/firmware"
CELL_A = 1.625  # NCR18650B: 0.5C at most
FAST = {"SDA": "8", "SCL": "9", "CHG_ON": "4"}
# The page's Reset starts the plant again too; a restart of the ESP32 alone leaves the charger as it was.
HANG = ("void loop() {\n", "void loop() {\n  if (Serial.peek() == 'H') {\n    volatile int x = 0;\n    while (true) x = x + 1;\n  }\n")
# Where the program reads its orders: a letter it reads there never gets to the top of loop().
HANG_READING = ("    const char c = Serial.read();\n", "    const char c = Serial.read();\n    volatile int x = 0;\n    while (c == 'H') x = x + 1;\n")
RESTART = ("void loop() {", "void loop() {\n  if (Serial.peek() == 'R') ESP.restart();")
PROGRAMS = {
    "bq25895": (FIRMWARE / "parts/bq25895/esp32-arduino/main.cpp", "charger-1s", {"SDA": "8", "SCL": "9"}, {"supply": 3, "celsius": 5, "soc": 30}),
    "SYS-02": (FIRMWARE / "esp32-arduino/labs/SYS-02/src/main.cpp", "encoder-motor", ENCODER_PINS, {}),
    "SYS-07": (FIRMWARE / "esp32-arduino/labs/SYS-07/src/main.cpp", None, {}, {}),
    "POT-07": (FIRMWARE / "esp32-arduino/labs/POT-07/src/main.cpp", "cell-node", {"ADC": "1", "DIV_ON": "2", "LOAD_ON": "10"}, {"guard": 1, "soc": 8, "load": 800, "fast": 600}),
    "POT-05": (FIRMWARE / "esp32-arduino/labs/POT-05/src/main.cpp", "fast-node", FAST, {"charger": 3, "soc": 30}),
    "POT-10": (FIRMWARE / "esp32-arduino/labs/POT-10/src/main.cpp", "fast-node", {**FAST, "LOAD_ON": "10"}, {"charger": 3, "soc": 30, "gauge": 1, "load": 600}),
    "fast": (FIRMWARE / "power/fast/esp32-arduino/main.cpp", "fast-node", FAST, {"charger": 3, "soc": 30}),
    "charge": (FIRMWARE / "power/charge/esp32-arduino/main.cpp", "charge-node", {"PGOOD": "4", "CHG": "5", "CHG_OFF": "6"}, {"chip": 2, "fast": 1, "soc": 30}),
    "POT-06": (FIRMWARE / "esp32-arduino/labs/POT-06/src/main.cpp", "charger-2s", {"SDA": "8", "SCL": "9"}, {"supply": 1, "top": 75, "bottom": 45}),
    "balance": (FIRMWARE / "power/balance/esp32-arduino/main.cpp", "charger-2s", {"SDA": "8", "SCL": "9"}, {"supply": 1, "top": 75, "bottom": 45}),
}


def _start(ws, name, options=None, *patches):
    path, model, pins, base = PROGRAMS[name]
    source = path.read_text(encoding="utf-8")
    for old, new in patches:
        assert source.count(old) == 1, old
        source = source.replace(old, new)
    build = client.post("/api/build", json={"board": BOARD, "lab": "PROYECTO", "files": {"main.cpp": source}}).json()
    assert build["ok"], build["log"][-2000:]
    if model:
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


@docker
def test_stopped_by_time_it_says_so_until_the_usb_is_unplugged():
    with _emulate() as ws:
        _start(ws, "charge", None, ("7UL * 3600 * 1000", "5000"), RESTART)
        _collect(ws, lambda s: "detenido, demasiado tiempo" in _serial(s), limit=900)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "R"}))  # a restart of the ESP32 does not forget it
        seen = _collect(ws, lambda s: "rst:" in _serial(s) and "detenido, demasiado tiempo" in _serial(s) and len(s) > 60, limit=900)
        assert "carga completa" not in _serial(seen) and "cargando" not in _serial(seen) and max(_amps(seen), default=0) == 0
        _knob(ws, supply=0)
        _collect(ws, lambda s: "sin USB" in _serial(s), limit=900)
        _knob(ws, supply=1)
        seen = _collect(ws, lambda s: "cargador: cargando" in _serial(s) and _amps(s)[-1:] > [0], limit=900)
        assert "carga completa" not in _serial(seen)


@docker
@pytest.mark.parametrize("name", ["POT-06", "balance"])
def test_with_a_cell_over_its_limit_the_charge_stops_and_only_a_person_starts_it_again(name: str):
    def order(text):
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": text + "\n"}))

    with _emulate() as ws:
        _start(ws, name, None, RESTART)
        _collect(ws, lambda s: any(a > 0.5 for a in _amps(s)), limit=900)
        _knob(ws, top=110)
        _collect(ws, lambda s: "PELIGRO: la celda de arriba" in _serial(s) and "carga detenida" in _serial(s), limit=900)
        order("sigue")  # not while the cell is over
        _collect(ws, lambda s: "no: una celda sigue sobre 4,20 V" in _serial(s), limit=900)
        _knob(ws, top=75)  # back in its range, by itself it does not start
        seen = _collect(ws, lambda s: _serial(s).count("carga detenida") >= 3, limit=900)
        assert max(_amps(seen)) == 0
        order("R")
        seen = _collect(ws, lambda s: _serial(s).count("carga detenida") >= 2 and "cargador: listo" in _serial(s), limit=900)
        assert max(_amps(seen), default=0) == 0
        order("sigue")
        _collect(ws, lambda s: "carga reanudada" in _serial(s) and _amps(s)[-1:] > [0.5], limit=900)


@docker
def test_an_empty_cell_stays_cut_after_a_restart_and_a_hung_program_cuts_it():
    def load(seen):
        return [s["ma"] for s in _states(seen)]

    with _emulate() as ws:
        _start(ws, "POT-07", None, HANG, ("  alive = millis();\n  static int low", "  if (Serial.peek() == 'R') ESP.restart();\n  alive = millis();\n  static int low"))
        _collect(ws, lambda s: "CORTE: celda vacia" in _serial(s), limit=900)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "R"}))
        seen = _collect(ws, lambda s: "rst:" in _serial(s) and _serial(s).split("rst:")[1].count("carga cortada") >= 3, limit=900)
        assert max(load(seen)[1:], default=0) == 0 and "vuelve la carga" not in _serial(seen)
        _knob(ws, soc=60)
        _collect(ws, lambda s: "vuelve la carga" in _serial(s) and load(s)[-1:] > [0], limit=900)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "H"}))
        seen = _collect(ws, lambda s: "rst:" in _serial(s), limit=1200)
        assert load(seen)[-1] == 0


@docker
def test_sys02_hung_takes_the_motor_in_hand_again():
    with _emulate() as ws:
        _start(ws, "SYS-02", None, HANG_READING)
        _collect(ws, lambda s: "pid: 100" in _serial(s), limit=4000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "sp 180\n"}))
        _collect(ws, lambda s: "pid: 180" in _serial(s) and _states(s) and abs(_states(s)[-1]["rpm"]) > 150, limit=9000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "H"}))
        seen = _collect(ws, lambda s: "rst:" in _serial(s) and "pid: 100" in _serial(s).split("rst:")[1], limit=9000)
        assert "SYS-02 velocidad constante lista" in _serial(seen)


@docker
def test_sys07_hung_leaves_the_esc_at_its_minimum_again():
    def pulses(seen):
        return [round(m["state"]["duty"] / m["state"]["hz"] * 1e6) if m["state"]["kind"] == "pwm" else m["state"]["level"] for m in seen if m["type"] == "pin" and m["pin"] == "4"]

    with _emulate() as ws:
        _start(ws, "SYS-07", None, HANG_READING)
        _collect(ws, lambda s: "listo para girar" in _serial(s), limit=4000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "gas 50\n"}))
        _collect(ws, lambda s: any(abs(p - 1500) <= 4 for p in pulses(s)), limit=4000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "H"}))
        seen = _collect(ws, lambda s: "rst:" in _serial(s) and "listo para girar" in _serial(s).split("rst:")[1], limit=4000)
        assert abs(pulses(seen)[-1] - 1000) <= 4, pulses(seen)


@docker
def test_the_part_example_hung_at_9_v_and_5_c_stays_under_what_a_cool_cell_takes():
    with _emulate() as ws:
        _start(ws, "bq25895", None, HANG)
        _collect(ws, lambda s: "cargador: listo" in _serial(s), limit=900)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "H"}))
        # The cell lives 60 times quicker: 25 % more is some 55 s of silence, past the 40 s of the chip's own watchdog.
        seen = _collect(ws, lambda s: any(x["left"] >= 55 for x in _states(s)), limit=3000)
        assert 0.7 < max(_amps(seen)) <= 0.81
        assert _serial(seen).count("carga rapida") <= 2, "it did not hang"
