import base64
import json
import math
import os
import re
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from firmlab_runner import labs, main, settings
from firmlab_runner.main import app

from .conftest import docker

client = TestClient(app)


def _emulate():
    """A websocket to /api/emulate once a slot is free. The runner frees a session's slot after it
    kills the emulator container, which TestClient does not wait for when the socket closes: without
    this, the fifth session in a row would be refused with "busy" (the runner's limit, as intended)."""
    deadline = time.monotonic() + 30
    while main._sessions > 0 and time.monotonic() < deadline:
        time.sleep(0.2)
    return client.websocket_connect("/api/emulate")


def test_lab_list():
    labs = client.get("/api/build/labs").json()["labs"]
    st26 = next(lab for lab in labs if lab["id"] == "ST-26")
    assert st26 == {"board": "nucleo-g474re", "id": "ST-26", "title": "Interrupt-driven UART", "format": "elf", "files": ["main.c"]}


def test_lab_source():
    body = client.get("/api/build/labs/esp32-s3-devkitc1/02-led").json()
    assert "ledcWrite" in body["files"]["main.cpp"]
    assert client.get("/api/build/labs/esp32-s3-devkitc1/nope").status_code == 404


def test_build_rejects_bad_files():
    r = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "ST-26", "files": {"../x.c": ""}})
    assert r.status_code == 422 and r.json()["detail"] == "bad_file_name"


def test_firmware_of_unknown_build():
    assert client.get("/api/build/0123456789abcdef/firmware").status_code == 404
    assert client.get("/api/build/..%2F..%2Fetc/firmware").status_code == 404


def test_emulate_needs_a_load_first():
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "x"}))
        assert ws.receive_json() == {"v": 1, "type": "status", "state": "error", "reason": "bad_request"}


def test_emulate_takes_the_pages_settings_before_the_load():
    """Etapa 27.4: the adapter sends the kept timing and a part's input before `load`; a serial line
    first is still refused, and so is a load the runner cannot find."""
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "timing", "mode": "real"}))
        ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "rc522", "values": {"card": 0}}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": "esp32-s3-devkitc1", "format": "bin", "url": "api/build/0123456789abcdef/firmware"}))
        message = ws.receive_json()
        assert message["type"] == "status" and message["reason"] != "bad_request"


def _collect(ws, until, limit=400):
    seen = []
    for _ in range(limit):
        message = ws.receive_json()
        seen.append(message)
        if until(seen):
            return seen
    raise AssertionError(seen[-5:])


def _serial(seen):
    return "".join(m["data"] for m in seen if m["type"] == "serial")


def _wire(seen, port):
    return b"".join(bytes(m["bytes"]) for m in seen if m["type"] == "uart-tx" and m["port"] == port)


def _log(seen, kind):
    """The entries of a bus log (i2c-log, spi-log). They come in batches of their own, before or after
    the serial text of the same moment: a test that checks both waits for both (C2.2)."""
    return [e for m in seen if m["type"] == kind for e in m["entries"]]


@docker
def test_st26_compiles_and_echoes_in_renode():
    source = client.get("/api/build/labs/nucleo-g474re/ST-26").json()["files"]
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "ST-26", "files": source}).json()
    assert build["ok"], build["log"]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": "nucleo-g474re", "format": "elf", "url": build["firmware"]}))
        assert (first := ws.receive_json())["type"] == "ready", first
        _collect(ws, lambda seen: "ready (HAL" in _serial(seen))
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "eco\r\n"}))
        _collect(ws, lambda seen: "eco" in _serial(seen))


def _build_st(lab):
    source = client.get(f"/api/build/labs/nucleo-g474re/{lab}").json()["files"]
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": lab, "files": source}).json()
    assert build["ok"], build["log"]
    return build


def _load(ws, build):
    ws.send_text(json.dumps({"v": 1, "type": "load", "board": "nucleo-g474re", "format": "elf", "url": build["firmware"]}))
    assert (first := ws.receive_json())["type"] == "ready", first


def _pins(seen, pin):
    return [m["state"] for m in seen if m["type"] == "pin" and m["pin"] == pin]


@docker
def test_st21_pwm_reaches_the_pin_and_b1_runs_its_isr():
    """Etapa 11.3: TIM3 CH1's duty on PA6, and B1 → EXTI13 → the ISR toggles LD2 and counts."""
    build = _build_st("ST-21")
    with _emulate() as ws:
        _load(ws, build)
        seen = _collect(ws, lambda seen: len({s.get("duty") for s in _pins(seen, "PA6")}) >= 2)
        assert {round(s["duty"], 2) for s in _pins(seen, "PA6") if s["kind"] == "pwm"} & {0.25, 0.5, 0.75}
        ws.send_text(json.dumps({"v": 1, "type": "input", "pin": "PC13", "value": 1}))
        ws.send_text(json.dumps({"v": 1, "type": "input", "pin": "PC13", "value": 0}))
        # The count (read by the monitor) and the LED (from the log) come in either order.
        _collect(ws, lambda seen: "lab_b1_presses = 1" in _serial(seen) and {"kind": "digital", "level": 1} in _pins(seen, "PA5"))


@docker
def test_st22_adc_reads_the_voltage_set_from_the_ui():
    """Etapa 11.3: 1.65 V on A0 (PA0, ADC1_IN1) reads about 2048 of 4095 with a 3.3 V reference."""
    build = _build_st("ST-22")
    with _emulate() as ws:
        _load(ws, build)
        _collect(ws, lambda seen: "ready (HAL" in _serial(seen))
        ws.send_text(json.dumps({"v": 1, "type": "input", "pin": "PA0", "value": 1.65}))
        seen = _collect(ws, lambda seen: re.search(r"lab_adc_raw = 20[0-9]{2}", _serial(seen)) is not None)
        assert "lab_adc_errors = 0" in _serial(seen) or "lab_adc_errors" not in _serial(seen)


@docker
def test_st25_reads_the_virtual_sensor_id_over_i2c():
    """Etapa 11.3 / 27B: I2C1 reads register 0xD0 of the BME688 at 0x76 (0x61), sim-core's model
    behind FirmLabI2C.cs, and the device server's log comes back as on the ESP32."""
    build = _build_st("ST-25")
    with _emulate() as ws:
        _load(ws, build)
        seen = _collect(ws, lambda seen: "lab_bme_id = 97 (0x61)" in _serial(seen) and any(e["op"] == "read" for e in _log(seen, "i2c-log")))
        log = _log(seen, "i2c-log")
        assert any(e["address"] == 0x76 and e["op"] == "read" and e["bytes"] == [0x61] for e in log)


@docker
def test_uno_blink_builds_to_an_intel_hex():
    """Etapa 11.1: built offline (--network none) with the atmelavr packages from bootstrap."""
    source = client.get("/api/build/labs/arduino-uno-r3/UNO-01").json()["files"]
    build = client.post("/api/build", json={"board": "arduino-uno-r3", "lab": "UNO-01", "files": source}).json()
    assert build["ok"], build["log"]
    hex_text = client.get(build["firmware"]).text
    assert hex_text.startswith(":") and hex_text.rstrip().endswith(":00000001FF")


@docker
def test_compile_error_points_at_the_student_line():
    r = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "ST-26", "files": {"main.c": "void uart_demo(void) {\n  int x = ;\n}\n"}})
    body = r.json()
    assert not body["ok"] and body["firmware"] is None
    assert body["diagnostics"][0]["file"] == "main.c" and body["diagnostics"][0]["line"] == 2


@docker
def test_02_led_pwm_follows_the_serial_commands():
    source = client.get("/api/build/labs/esp32-s3-devkitc1/02-led").json()["files"]
    build = client.post("/api/build", json={"board": "esp32-s3-devkitc1", "lab": "02-led", "files": source}).json()
    assert build["ok"], build["log"]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": "esp32-s3-devkitc1", "format": "bin", "url": build["firmware"]}))
        assert (first := ws.receive_json())["type"] == "ready", first
        seen = _collect(ws, lambda seen: "Now: mode=fade" in _serial(seen), limit=4000)
        assert any(m["type"] == "pin" and m["pin"] == "4" and m["state"]["kind"] == "pwm" for m in seen)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "on\n"}))
        _collect(
            ws,
            lambda seen: any(m["type"] == "pin" and m["pin"] == "4" and m["state"].get("duty") == 1 for m in seen),
            limit=4000,
        )


def test_build_queue_is_bounded(monkeypatch):
    """With every slot taken and the queue full, a build is refused at once instead of waiting."""
    import firmlab_runner.main as main

    monkeypatch.setattr(main.settings, "BUILD_QUEUE", 0)
    monkeypatch.setattr(main, "_build_slot", __import__("asyncio").Semaphore(0))
    r = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "ST-26", "files": {"main.c": ""}})
    assert r.status_code == 429 and r.json()["detail"] == "build_busy"


def test_emulator_origin_check():
    """Etapa 12.6: a page on another site cannot open the emulator; the guide and tools can."""
    from firmlab_runner.main import origin_allowed

    assert origin_allowed(None, "runner:8001")  # not a browser
    assert origin_allowed("https://guide.example.edu", "guide.example.edu")  # same host
    assert origin_allowed("http://127.0.0.1:5180", "course.example.edu")  # the launcher's guide
    assert origin_allowed("http://localhost:5173", "localhost:8001")
    assert not origin_allowed("https://evil.example.com", "guide.example.edu")
    assert not origin_allowed("null", "guide.example.edu")
    assert not origin_allowed("https://guide.example.edu.evil.com", "guide.example.edu")


def test_emulator_refuses_a_foreign_origin():
    import pytest
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect("/api/emulate", headers={"origin": "https://evil.example.com"}) as ws:
            ws.receive_json()
    assert closed.value.code == 1008


@docker
def test_sen02_compiles_to_webassembly_and_reports_the_students_errors():
    """Etapa 17.5: wasi-sdk compila el driver del BME688 con el ejemplo cambiado por el alumno."""
    source = client.get("/api/build/labs/esp32-s3-devkitc1/SEN-02").json()["files"]
    files = {**source, "main.c": source["main.c"].replace("vTaskDelay(pdMS_TO_TICKS(1000));", "vTaskDelay(pdMS_TO_TICKS(500));")}
    build = client.post("/api/build", json={"board": "esp32-s3-devkitc1", "lab": "SEN-02", "files": files}).json()
    assert build["ok"] and build["format"] == "wasm", build["log"]
    wasm = client.get(f"/{build['firmware']}").content
    assert wasm[:4] == b"\0asm"
    broken = {**source, "bme688.c": source["bme688.c"] + "\nint broken = ;\n"}
    failed = client.post("/api/build", json={"board": "esp32-s3-devkitc1", "lab": "SEN-02", "files": broken}).json()
    assert not failed["ok"]
    assert [d["file"] for d in failed["diagnostics"] if d["severity"] == "error"] == ["bme688.c"]


# Etapa 22: una variante STM32duino compila sin red y corre en el mismo Renode que la HAL.
@docker
def test_sta03_stm32duino_compiles_and_echoes_in_renode():
    source = client.get("/api/build/labs/nucleo-g474re/STA-03").json()["files"]
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-03", "files": source}).json()
    assert build["ok"], build["log"]
    with _emulate() as ws:
        _load(ws, build)
        _collect(ws, lambda seen: "STA-03 en la NUCLEO" in _serial(seen))
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "on\n"}))
        seen = _collect(ws, lambda seen: "eco: on" in _serial(seen) and {"kind": "digital", "level": 1} in _pins(seen, "PA5"))


# Etapa 27B: STA-04, la Wire de STM32duino con el driver del bloque bme688, en el I²C de FirmLab.
@docker
def test_sta04_reads_the_bme688_through_the_device_server_in_renode():
    source = client.get("/api/build/labs/nucleo-g474re/STA-04").json()["files"]
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-04", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        _load(ws, build)
        ws.send_text(json.dumps({"v": 1, "type": "i2c", "model": "bme688", "address": 0x76, "values": {"celsius": 30.5}}))
        seen = _collect(ws, lambda seen: "T=30.50 C" in _serial(seen) and any(e["op"] == "read" for e in _log(seen, "i2c-log")), limit=4000)
        assert "STA-04: BME688 en 0x76 por PB9/PB8: ok" in _serial(seen)
        log = _log(seen, "i2c-log")
        assert log and all(e["ack"] for e in log)


# Etapa 27B.3: SPI1 de la NUCLEO (FirmLabSPI.cs) con las piezas SPI del servidor de dispositivos.
@docker
def test_sta05_reads_the_mcp3008_sliders_over_spi_in_renode():
    source = client.get("/api/build/labs/nucleo-g474re/STA-05").json()["files"]
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-05", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        _load(ws, build)
        ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "mcp3008", "values": {"ch0": 1.65, "ch3": 3.3}}))
        seen = _collect(ws, lambda seen: "MCP3008: 512 0 0 1023 0 0 0 0" in _serial(seen) and _log(seen, "spi-log"), limit=4000)
        frames = _log(seen, "spi-log")
        # One chip-select per reading: the CS pulses between them reach the part.
        assert frames and all(e["id"] == "mcp3008" and e["count"] == 3 for e in frames)


@docker
def test_nucleo_spi_reaches_the_rc522_and_draws_on_the_st7789():
    sketch = (Path(__file__).parent / "fixtures" / "nucleo_spi_parts.cpp").read_text(encoding="utf-8")
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-05", "files": {"main.cpp": sketch}}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        _load(ws, build)
        seen = _collect(ws, lambda seen: any(m["type"] == "display" and m["w"] == 10 for m in seen), limit=4000)
        assert "RC522 VersionReg = 0x92" in _serial(seen)
        square = next(m for m in seen if m["type"] == "display" and m["w"] == 10)
        assert base64.b64decode(square["rgb565"]) == b"\xf8\x00" * 100


@docker
def test_nucleo_hears_the_rc522_by_its_interrupt():
    """C3.6: the reader's IRQ reaches EXTI through D2 (PA10). The sketch never polls it: with no card there is
    no interrupt, and the card's ATQA is read after one."""
    sketch = (Path(__file__).parent / "fixtures" / "nucleo_rc522_irq.cpp").read_text(encoding="utf-8")
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-05", "files": {"main.cpp": sketch}}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        _load(ws, build)
        before = _serial(_collect(ws, lambda seen: "pedidos 10" in _serial(seen), limit=6000))
        assert "listo" in before and "IRQ" not in before
        ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "rc522", "values": {"card": 0}}))
        after = _serial(_collect(ws, lambda seen: "IRQ 2:" in _serial(seen), limit=6000))
        assert "2 bytes, ATQA 04 00" in after


@docker
def test_nucleo_hears_the_rc522_while_it_reads_an_i2c_sensor():
    """C3.13: the change of the IRQ line comes back in the reply to any request. With I2C1 busy it used to get lost."""
    quiet = (Path(__file__).parent / "fixtures" / "nucleo_rc522_irq.cpp").read_text(encoding="utf-8")
    busy = quiet
    for old, new in (("#include <SPI.h>", "#include <SPI.h>\n#include <Wire.h>"), ("  SPI.begin();", "  SPI.begin();\n  Wire.begin();"), ("  delay(100);\n}", """  for (const uint32_t from = millis(); millis() - from < 100;) {
    Wire.beginTransmission(0x76);
    Wire.write(0xD0);
    Wire.endTransmission();
    Wire.requestFrom(0x76, 1);
    if (Wire.read() != 0x61) Serial.println("sin BME688");
  }
}""")):
        assert busy.count(old) == 1
        busy = busy.replace(old, new)

    def interrupts(sketch: str) -> int:
        """In 20 requests with the card there. A card nobody selects answers one REQA and not the next (ISO 14443-3)."""
        build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-05", "files": {"main.cpp": sketch}}).json()
        assert build["ok"], build["log"][-2000:]
        with _emulate() as ws:
            _load(ws, build)
            ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "rc522", "values": {"card": 0}}))
            text = _serial(_collect(ws, lambda seen: "pedidos 40" in _serial(seen), limit=20000))
        assert "sin BME688" not in text
        part = text.split("pedidos 20")[1].split("pedidos 40")[0]
        return part.count("2 bytes, ATQA 04 00")

    without, with_i2c = interrupts(quiet), interrupts(busy)
    print("interrupts in 20 requests:", without, with_i2c)
    assert without >= 9 and abs(with_i2c - without) <= 1


@docker
def test_espa04_arduino_esp32_compiles_for_both_boards():
    for board in ("esp32-s3-devkitc1", "im-v2"):
        source = client.get(f"/api/build/labs/{board}/ESPA-04").json()["files"]
        build = client.post("/api/build", json={"board": board, "lab": "ESPA-04", "files": source}).json()
        assert build["ok"], build["log"][-2000:]
        assert build["format"] == "bin" and build["firmware"]


@docker
def test_espa04_reads_the_bme688_inside_qemu():
    """Etapa 27A.1: Wire on the ESP32-S3's I2C controller (the edu patch) reaches sim-core's BME688
    in the device server; the value the page sets is the one the firmware prints, and the page
    gets the transaction log."""
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/ESPA-04").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "ESPA-04", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert (first := ws.receive_json())["type"] == "ready", first
        assert first["peripherals"]["i2c"] == "ok"
        ws.send_text(json.dumps({"v": 1, "type": "i2c", "model": "bme688", "address": 0x76, "values": {"celsius": 30.5}}))
        seen = _collect(ws, lambda seen: "T=30.50 C" in _serial(seen) and any(e["op"] == "read" for e in _log(seen, "i2c-log")), limit=4000)
        assert "BME688 en 0x76 por SDA GPIO8, SCL GPIO9: ok" in _serial(seen)
        log = _log(seen, "i2c-log")
        assert any(e["address"] == 0x76 and e["op"] == "read" and e["reg"] == 0xD0 and e["bytes"] == [0x61] for e in log)


@docker
def test_espa02_reads_the_potentiometer_inside_qemu():
    """C3.1: a sketch with analogRead used to hang before setup(). It starts, reads the page's voltage
    and dims its LED with it."""
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/ESPA-02").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "ESPA-02", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert (first := ws.receive_json())["type"] == "ready", first
        assert first["peripherals"]["adc"] == "partial"
        for volts, raw in ((1.0, 1321), (3.3, 4095), (0.0, 0)):
            ws.send_text(json.dumps({"v": 1, "type": "input", "pin": "1", "value": volts}))

            def followed(seen):
                # ESP-IDF corrects a real chip's curvature, which this ideal converter does not have: up to 6 % low.
                pairs = re.findall(r"adc= *(\d+) +(\d+) mV", _serial(seen))
                read = any(abs(int(r) - raw) <= 1 and 0 <= min(volts, 3.1) * 1000 + 20 - int(mv) <= 220 for r, mv in pairs)
                return read and any(p["kind"] == "pwm" and abs(p["duty"] - raw / 4095) < 0.01 for p in _pins(seen, "4"))

            _collect(ws, followed, limit=4000)


UART_ECHO_ESP32 = """#include <Arduino.h>
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600, SERIAL_8N1, 18, 17);
}
void loop() {
  static String line;
  while (Serial1.available()) {
    char c = Serial1.read();
    if (c != '\\n') { line += c; continue; }
    Serial1.print("eco " + line + "\\n");
    Serial.println("llego " + line);
    line = "";
  }
}
"""
# USART1 on PC4/PC5 (D1/D0), by hand: the course's template only sets USART2.
UART_ECHO_NUCLEO = """#include "main.h"
#include <string.h>
static UART_HandleTypeDef wire;
void project_main(void) {
    __HAL_RCC_USART1_CLK_ENABLE();
    __HAL_RCC_GPIOC_CLK_ENABLE();
    GPIO_InitTypeDef gpio = {0};
    gpio.Pin = GPIO_PIN_4 | GPIO_PIN_5;
    gpio.Mode = GPIO_MODE_AF_PP;
    gpio.Alternate = GPIO_AF7_USART1;
    HAL_GPIO_Init(GPIOC, &gpio);
    wire.Instance = USART1;
    wire.Init.BaudRate = 9600;
    wire.Init.WordLength = UART_WORDLENGTH_8B;
    wire.Init.StopBits = UART_STOPBITS_1;
    wire.Init.Parity = UART_PARITY_NONE;
    wire.Init.Mode = UART_MODE_TX_RX;
    HAL_UART_Init(&wire);
    char line[64] = "eco ";
    size_t n = 4;
    for (;;) {
        uint8_t c;
        if (HAL_UART_Receive(&wire, &c, 1, 10) != HAL_OK) continue;
        line[n++] = (char)c;
        if (c != '\\n' && n < sizeof line) continue;
        HAL_UART_Transmit(&wire, (uint8_t *)line, (uint16_t)n, 200);
        n = 4;
    }
}
"""


@docker
@pytest.mark.parametrize(
    ("board", "fmt", "port", "name", "source"),
    [("esp32-s3-devkitc1", "bin", "uart1", "main.cpp", UART_ECHO_ESP32), ("nucleo-g474re", "elf", "usart1", "project.c", UART_ECHO_NUCLEO)],
)
def test_a_wired_port_exchanges_a_hundred_lines(board, fmt, port, name, source):
    """C3.2: the port a project joins to another board says its speed and carries bytes both ways, in
    order and with none missing; its console stays apart."""
    build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": {name: source}}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": fmt, "url": build["firmware"], "features": ["caps", "uart"]}))
        assert (first := ws.receive_json())["type"] == "ready", first
        assert first["peripherals"][port] == "ok"
        ws.send_text(json.dumps({"v": 1, "type": "uart-open", "port": port, "on": True}))
        config = _collect(ws, lambda seen: seen[-1]["type"] == "uart-config" and seen[-1]["port"] == port, limit=4000)[-1]
        assert abs(config["baud"] - 9600) < 50 and (config["dataBits"], config["parity"], config["stopBits"]) == (8, "none", 1)
        got = b""
        for k in range(10):
            lines = "".join(f"linea {k * 10 + i}\n" for i in range(10)).encode()
            ws.send_text(json.dumps({"v": 1, "type": "uart-rx", "port": port, "bytes": list(lines)}))
            wanted = (k + 1) * 10

            def echoed(seen):
                return (got + _wire(seen, port)).count(b"\n") >= wanted

            got += _wire(_collect(ws, echoed, limit=4000), port)
        assert got.decode().splitlines() == [f"eco linea {i}" for i in range(100)]
        # C3.12: with the board paused nobody reads. 2000 short messages used to end the session near the 280th.
        ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": 0}))
        for i in range(2000):
            ws.send_text(json.dumps({"v": 1, "type": "uart-rx", "port": port, "bytes": list(f"p{i:08d}\n".encode())}))
        for bad in ([300], ["a"], None):
            ws.send_text(json.dumps({"v": 1, "type": "uart-rx", "port": port, "bytes": bad}))
        ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": 1}))
        # the sketch answers more than it hears and in the end loses some, as on the bench: the first ones arrive whole
        late = _wire(_collect(ws, lambda seen: _wire(seen, port).count(b"\n") >= 20, limit=4000), port)
        assert late.decode().splitlines()[:20] == [f"eco p{i:08d}" for i in range(20)]


@docker
@pytest.mark.parametrize("board", ["esp32-s3-devkitc1", "esp32-s3-wroom-1"])
def test_a_generated_esp32_project_runs_its_led_and_motor_in_qemu(board: str):
    """Línea T, T2.7: a project's Arduino-ESP32 sketch builds as PROYECTO and drives its pins.
    Línea P, P4.2: and the same on the bare WROOM-1 module, with the DevKitC's firmware project."""
    sketch = """#include <Arduino.h>
static uint32_t seq;
void setup() {
  Serial.begin(115200);
  pinMode(4, OUTPUT);
  pinMode(10, OUTPUT); pinMode(11, OUTPUT); pinMode(12, OUTPUT); pinMode(13, OUTPUT);
  digitalWrite(13, HIGH);
}
void loop() {
  digitalWrite(4, (seq & 1) ? HIGH : LOW);
  digitalWrite(10, HIGH);
  digitalWrite(11, LOW);
  analogWrite(12, 180);
  Serial.printf("vuelta %u\\r\\n", (unsigned)seq++);
  delay(100);
}
"""
    build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": {"main.cpp": sketch}}).json()
    assert build["ok"], build["log"][-2000:]
    assert build["format"] == "bin"
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        seen = _collect(ws, lambda seen: "vuelta 4" in _serial(seen), limit=4000)
        assert "vuelta 4" in _serial(seen)
        assert {1, 0} <= {p.get("level") for p in _pins(seen, "4")}
        assert any(p["kind"] == "pwm" and abs(p["duty"] - 180 / 255) < 0.02 for p in _pins(seen, "12"))
        assert any(p.get("level") == 1 for p in _pins(seen, "13"))


@docker
def test_sen03_runs_its_whole_firmware_in_qemu():
    """Etapa 27A.2: the BMI270 lab compiled for the chip (format "bin") boots in QEMU, uploads the
    8 KB configuration file through the I2C controller (END-chunked commands) and reads data."""
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/SEN-03").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "SEN-03", "files": source, "format": "bin"}).json()
    assert build["ok"], build["log"][-2000:]
    assert build["format"] == "bin"
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        ws.send_text(json.dumps({"v": 1, "type": "i2c", "model": "bmi270", "address": 0x68, "values": {"ax": 0.5}}))
        seen = _collect(ws, lambda seen: "acc 500 0" in _serial(seen), limit=6000)
        assert "BMI270 status 1" in _serial(seen)


@docker
def test_rfid_lab_reads_a_virtual_card_and_draws_on_the_display_in_qemu():
    """Etapa 27.4: R3 in QEMU. The RC522 on SPI3 (SS GPIO15, IRQ GPIO13) finds the card the page put
    on the reader, and the ST7789 on SPI2 sends its frames. Needs `make esp-labs-deps` once."""
    if not (main.settings.REPO / "upstream" / "esp-labs" / ".pio" / "libdeps" / "rfid-lab-r3").is_dir():
        pytest.skip("the RFID lab's libraries are not there: make esp-labs-deps")
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/rfid-lab-r3").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "rfid-lab-r3", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": build["format"], "url": build["firmware"]}))
        ready = ws.receive_json()
        assert ready["type"] == "ready" and ready["peripherals"]["spi"] == "ok"
        ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "rc522", "values": {"card": 0}}))
        seen = _collect(ws, lambda seen: "card F0:1A:27:01" in _serial(seen) and any(e["id"] == "rc522" for e in _log(seen, "spi-log")), limit=20000)
        assert "VersionReg 0x92" in _serial(seen)
        assert any(m["type"] == "display" and m["id"] == "st7789" for m in seen)
        assert any(m["type"] == "spi-log" and any(e["id"] == "rc522" for e in m["entries"]) for m in seen)


PACE_SKETCH = """#include <Arduino.h>
void setup() { Serial.begin(115200); }
void loop() {
  Serial.printf("t=%lu\\n", (unsigned long)millis());
  delay(50);
}
"""


@docker
@pytest.mark.parametrize(("board", "lab", "format"), [("esp32-s3-devkitc1", "ESPA-04", "bin"), ("nucleo-g474re", "STA-03", "elf")])
def test_the_emulator_follows_the_pace_the_page_asks_for(board, lab, format):
    """Línea T, T1.3: QEMU y Renode anuncian que pueden, y el `millis()` del programa lo muestra: a
    0,25 avanza un cuarto del reloj de pared, en pausa nada, y al seguir no salta."""
    import threading

    source = client.get(f"/api/build/labs/{board}/{lab}").json()["files"]
    files = {name: PACE_SKETCH if name == "main.cpp" else text for name, text in source.items()}
    build = client.post("/api/build", json={"board": board, "lab": lab, "files": files}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": format, "url": build["firmware"], "features": ["caps", "uart"]}))
        assert ws.receive_json()["type"] == "ready"
        assert ws.receive_json() == {"v": 1, "type": "capabilities", "pause": True, "rate": {"min": 0.1, "max": 4}, "uartConfig": board.startswith("nucleo")}
        text = ""
        uarts = []

        def stamps_until(more):
            """Los `millis()` impresos hasta avanzar `more` ms desde el primero que llega ahora."""
            nonlocal text
            first = None
            out = []
            for _ in range(4000):
                message = ws.receive_json()
                if message["type"] == "uart-config":
                    uarts.append(message)
                if message["type"] != "serial":
                    continue
                text += message["data"]
                *lines, text = text.split("\n")
                for line in lines:
                    match = re.fullmatch(r"t=(\d+)\r?", line)
                    if match:
                        out.append(int(match.group(1)))
                        first = out[0] if first is None else first
                if out and out[-1] - first >= more:
                    return out
            raise AssertionError(out[-5:])

        stamps_until(500)  # arrancó
        ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": 0.25}))
        stamps_until(100)  # lo que venía en camino
        start = time.monotonic()
        seen = stamps_until(500)
        ratio = (seen[-1] - seen[0]) / 1000 / (time.monotonic() - start)
        assert 0.15 < ratio < 0.32, ratio
        ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": 0}))
        resume = threading.Timer(2.0, lambda: ws.send_text(json.dumps({"v": 1, "type": "pace", "rate": 1})))
        start = time.monotonic()
        resume.start()
        after = stamps_until(200)
        assert time.monotonic() - start > 1.9
        steps = [b - a for a, b in zip([seen[-1], *after], after)]
        assert max(steps) < 120, steps
        # T3.2: Renode lee el puerto (115 176 baudios reales); QEMU no puede y no lo inventa.
        real = [(u["port"], u["dataBits"], u["parity"], u["stopBits"]) for u in uarts]
        assert real == ([("usart2", 8, "none", 1)] if board.startswith("nucleo") else [])
        assert all(abs(u["baud"] / 115200 - 1) < 0.01 for u in uarts)


def _sta06(**changes: str) -> tuple[int, int, int]:
    """What STA-06 reports after a few seconds: sent, read and lost."""
    source = client.get("/api/build/labs/nucleo-g474re/STA-06").json()["files"]["main.cpp"]
    for name, value in changes.items():
        source, n = re.subn(rf"(\b{name} = )[^;]+;", rf"\g<1>{value};", source, count=1)
        assert n == 1
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-06", "files": {"main.cpp": source}}).json()
    assert build["ok"], build["log"][-2000:]
    line = re.compile(r"enviados (\d+) leidos (\d+) overrun (\d+)\r?\n")
    with _emulate() as ws:
        _load(ws, build)
        seen = _collect(ws, lambda seen: len(line.findall(_serial(seen))) >= 3, limit=4000)
    sent, read, lost = map(int, line.findall(_serial(seen))[-1])
    print("STA-06", changes, sent, read, lost)
    return sent, read, lost


# Línea T, T6 (ST-27): 20 ms of other work are 20 bytes at one per ms: one place loses most of them, 16
# places some, 64 none.
@docker
def test_sta06_polling_loses_bytes_and_a_big_enough_ring_does_not():
    sent, read, lost = _sta06()
    assert lost > sent * 0.8 and read + lost in range(sent - 2, sent + 3)
    assert _sta06(USE_BUFFER="true")[2] == 0
    assert _sta06(USE_BUFFER="true", SIZE="16")[2] > 0


# Línea T, T2d: the ESC on the ESP32-S3 (LEDC) and, since C3.3, on the NUCLEO (TIM3). The page computes the motor from these reports, so the pulse has
# to come as a 50 Hz PWM with its real width, and stop when the program lets go of the pin.
@docker
@pytest.mark.parametrize(("board", "fmt", "wire"), [("esp32-s3-devkitc1", "bin", "4"), ("nucleo-g474re", "elf", "PA6")])
def test_sys07_arms_and_gives_throttle_in_the_emulators(board: str, fmt: str, wire: str):
    source = client.get(f"/api/build/labs/{board}/SYS-07").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "SYS-07", "files": source}).json()
    assert build["ok"], build["log"][-2000:]

    def pulses(seen):
        return [round(m["state"]["duty"] / m["state"]["hz"] * 1e6) if m["state"]["kind"] == "pwm" else m["state"]["level"] for m in seen if m["type"] == "pin" and m["pin"] == wire]

    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": fmt, "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        seen = _collect(ws, lambda seen: "listo para girar" in _serial(seen), limit=4000)
        assert abs(pulses(seen)[-1] - 1000) <= 4, pulses(seen)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "gas 50\n"}))
        seen = _collect(ws, lambda seen: any(abs(p - 1500) <= 4 for p in pulses(seen)), limit=4000)
        assert "gas: 50 % = 1500 us" in _serial(seen)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "mal\n"}))
        seen = _collect(ws, lambda seen: "el ESC no arma" in _serial(seen) and any(abs(p - 1300) <= 4 for p in pulses(seen)), limit=4000)
        assert pulses(seen)[0] == 0, pulses(seen)   # with no signal first: the ESC forgets it was armed


@docker
def test_obj07_ramps_and_reverses_inside_qemu():
    source = client.get("/api/build/labs/esp32-s3-devkitc1/OBJ-07").json()["files"]
    build = client.post("/api/build", json={"board": "esp32-s3-devkitc1", "lab": "OBJ-07", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": "esp32-s3-devkitc1", "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        _collect(ws, lambda seen: "OBJ-07 listo" in _serial(seen), limit=4000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "rampa 60\n"}))
        _collect(ws, lambda seen: "rampa: lista en 60" in _serial(seen), limit=4000)
        ws.send_text(json.dumps({"v": 1, "type": "serial", "data": "invertir\n"}))
        _collect(ws, lambda seen: "invertir: ahora al otro lado" in _serial(seen), limit=4000)


def _states(seen) -> list[dict]:
    return [m["state"] for m in seen if m["type"] == "device" and m["id"] == "system"]


# C3.3: SYS-08 with the Uno's criteria (packages/sim-core/src/systems/machines.test.ts): the prescaler, a
# place within 2 mm, what it cannot reach, and no joint pushed against its limit.
@docker
@pytest.mark.parametrize(("board", "fmt", "pins"), [("esp32-s3-devkitc1", "bin", {"SDA": "8", "SCL": "9"}), ("nucleo-g474re", "elf", {"SDA": "PB9", "SCL": "PB8"})])
def test_sys08_draws_with_the_pca9685(board: str, fmt: str, pins: dict[str, str]):
    source = client.get(f"/api/build/labs/{board}/SYS-08").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "SYS-08", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": "pca-arm", "pins": pins}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": fmt, "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        seen = _collect(ws, lambda seen: "en casa" in _serial(seen), limit=4000)
        assert "preescalador 121, 50.03 Hz" in _serial(seen)

        def say(order: str, until: str) -> list[dict]:
            ws.send_text(json.dumps({"v": 1, "type": "serial", "data": f"{order}\n"}))
            return _collect(ws, lambda seen: until in _serial(seen), limit=6000)

        say("punto 120 40 60", "angulos: 18.4")
        # the servos finish after the last order: the arm moves on with the emulator's clock
        near = lambda s: math.dist((s["x"], s["y"], s["z"]), (120, 40, 60)) < 2
        seen = _collect(ws, lambda seen: any(near(s) for s in _states(seen)), limit=4000)
        last = _states(seen)[-1]
        assert last["prescale"] == 121 and last["refused"] == 0 and last["limit"] is False
        say("punto 400 0 60", "inalcanzable: muy lejos")
        say("dibuja", "cuadro listo")


# Línea P, P2: the catalogue's screens on the ESP32-S3, with the examples their pages show, unchanged.
@docker
def test_the_oled_and_the_lcd_draw_inside_qemu():
    board = "esp32-s3-devkitc1"
    parts = Path(__file__).resolve().parents[3] / "packs/firmware/parts"

    def last(part: str, model: str, done) -> dict:
        files = {"main.cpp": (parts / part / "esp32-arduino/main.cpp").read_text(encoding="utf-8")}
        build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": files}).json()
        assert build["ok"], build["log"][-2000:]
        with _emulate() as ws:
            ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": model, "pins": {"SDA": "8", "SCL": "9"}}))
            ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
            assert ws.receive_json()["type"] == "ready"
            seen = _collect(ws, lambda seen: any(done(s) for s in _states(seen)), limit=6000)
            assert "error" not in _serial(seen)
            return next(s for s in _states(seen) if done(s))

    def lit(px: str, x: int, y: int) -> int:
        return int(px[(y * 16 + x // 8) * 2 :][:2], 16) >> (7 - x % 8) & 1

    # a whole picture: its frame, the F of its name and one dot of the wave in each column
    whole = lambda s: s["on"] and len(s["px"]) == 2048 and lit(s["px"], 127, 63) and lit(s["px"], 22, 21) and all(any(lit(s["px"], x, y) for y in range(29, 56)) for x in (4, 60, 123))
    px = last("ssd1306", "ssd1306", whole)["px"]
    assert [lit(px, 0, 0), lit(px, 127, 0), lit(px, 0, 63), lit(px, 28, 8), lit(px, 3, 3)] == [1, 1, 1, 1, 0]
    text = last("lcd-16x2-i2c", "lcd-i2c", lambda s: " s" in s["line2"])
    assert text["line1"].strip() == "FirmLab" and text["light"] is True


# Línea P, P5: the power chips that speak I²C, with their pages' examples, on the ESP32-S3: the part, its
# controls, what the program prints, and what the chip did.
@docker
@pytest.mark.parametrize(
    ("part", "knobs", "printed", "did"),
    [
        ("bq25895", {"supply": 2, "soc": 30, "celsius": 25}, "carga rapida: celda", lambda s: 0.5 < s["amps"] <= 0.81),
        ("bq25887", {"supply": 1, "top": 75, "bottom": 45}, "baja la de arriba", lambda s: s["draining"] == "top"),
        ("bq76920", {"amps": 0, "c1": 62, "c2": 55, "c3": 58}, "baja la 1", lambda s: s["balancing"] == "1" and s["charge"] and s["discharge"]),
        ("max17048", {"soc": 60, "load": 300}, " V carga: ", lambda s: 50 < s["left"] <= 60),
        ("stusb4500", {"charger": 3}, "oferta 2 del cargador", lambda s: s["volts"] == 9),
        # P3, batch 1: the measuring chips.
        ("sht31", {"celsius": 31.4, "rh": 62}, "temperatura: 31.4 humedad: 62.0", lambda s: s["early"] == 0),
        ("bh1750", {"lux": 420}, "luz: 420 lx", lambda s: s["powered"]),
        ("vl53l0x", {"mm": 735}, "distancia: 735 mm", lambda s: s["seen"]),
        ("ads1115", {"a0": 1.25, "a1": 0.5}, "A0: 1.2500 V", lambda s: s["range"] == 4.096),
        ("ds3231", {"celsius": 19.75}, "2026-03-09 08:30:01 19.75 C", lambda s: not s["stopped"]),
        ("ina219", {"volts": 12, "ma": 250}, "tension: 12.00 V corriente: 250.0 mA", lambda s: s["calibrated"]),
        ("ina226", {"volts": 12, "ma": 250}, "tension: 12.00 V corriente: 250.0 mA", lambda s: s["calibrated"]),
        # Batch 2.
        ("max30102", {"finger": 1, "bpm": 72}, "pulso: 7", lambda s: s["measuring"]),
        ("apds-9960", {"mm": 100, "lux": 500}, "proximidad: 240 luz: 4", lambda s: s["gestures"]),
    ],
)
def test_a_catalogue_chip_answers_inside_qemu(part: str, knobs: dict[str, float], printed: str, did):
    board = "esp32-s3-devkitc1"
    packs = Path(__file__).resolve().parents[3] / "packs"
    files = {"main.cpp": (packs / "firmware/parts" / part / "esp32-arduino/main.cpp").read_text(encoding="utf-8")}
    model = json.loads((packs / "components" / part / "module.json").read_text(encoding="utf-8"))["simulation"]["run"]["device"]
    build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": files}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": model, "pins": {"SDA": "8", "SCL": "9"}, "options": knobs}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        seen = _collect(ws, lambda seen: printed in _serial(seen[-400:]) and any(did(s) for s in _states(seen[-400:])), limit=1500)
        assert "error" not in _serial(seen)


# Línea P, P7.1: a chip of the student's own, from its table (packages/sim-core/src/parts/own-chip.ts), with the
# program its page writes: the numbers are the page's example (sim-core's own-chip.test.ts has the same).
@docker
def test_a_chip_of_the_students_own_answers_inside_qemu():
    board = "esp32-s3-devkitc1"
    source = Path(__file__).resolve().parents[3] / "packs/firmware/tools/own-chip/esp32-arduino/main.cpp"
    build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": {"main.cpp": source.read_text(encoding="utf-8")}}).json()
    assert build["ok"], build["log"][-2000:]
    table = {"address": 0x2A, "registers": 5, "r0a": 0, "r0v": 0x5A, "r1a": 1, "r1f": 1, "r1m": 1, "r1v": 1,
             "r2a": 2, "r2b": 2, "r2i": 0, "r2l": 0.1, "r3a": 4, "r3b": 2, "r3f": 4, "r3i": 1, "r3l": 0.0625,
             "r4a": 6, "r4b": 2, "r4f": 1, "r4v": 1500, "in0": 80, "in1": -3.5}
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "own-chip", "model": "own-chip", "pins": {}, "options": table}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        seen = _collect(ws, lambda seen: "LIMIT: 5DC" in _serial(seen), limit=1500)
        for line in ("ID: 5A", "CTRL: 1", "LEVEL: 80.0", "TEMP: -3.50"):
            assert line in _serial(seen)
        ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "own-chip", "values": {"in0": 123.5}}))
        seen = _collect(ws, lambda seen: "LEVEL: 123.5" in _serial(seen), limit=1500)
        assert "error" not in _serial(seen)


# C3.3: SYS-03 with the Uno's criteria (packages/sim-core/src/systems/labs.test.ts): a turn is 3200 pulses,
# with the ramp no microstep is lost, and without it the rotor stays behind though the program says "listo".
@docker
def test_sys03_loses_steps_only_without_the_ramp_inside_qemu():
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/SYS-03").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "SYS-03", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": "step-dir", "pins": {"STEP": "4", "DIR": "5", "ENABLE": "6"}, "options": {"microsteps": 16}}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"

        def rest(asked: int, done: str) -> dict:
            """The driver's state once it was asked for `asked` microsteps and the program said `done`."""
            seen = _collect(ws, lambda seen: done in _serial(seen) and any(s["asked"] == asked for s in _states(seen)), limit=8000)
            print(_serial(seen)[-80:], [s for s in _states(seen) if s["asked"] == asked][-1])
            return [s for s in _states(seen) if s["asked"] == asked][-1]

        def say(order: str) -> None:
            ws.send_text(json.dumps({"v": 1, "type": "serial", "data": f"{order}\n"}))

        first = rest(3200, "listo: 3200 pulsos en ")
        assert (first["position"], first["lost"], first["short"]) == (3200, 0, 0)
        say("rampa 0")
        say("va 1")
        without = rest(6400, "listo: 3200 pulsos en ")
        assert without["lost"] > 1600
        say("rampa 1")
        say("va -1")
        back = rest(3200, "listo: 3200 pulsos en ")
        assert (back["position"], back["lost"]) == (without["position"] - 3200, without["lost"])


ENCODER_PINS = {"A": "4", "B": "5", "AIN1": "6", "AIN2": "7", "PWMA": "15", "STBY": "16"}


def _sys02(options: dict[str, float], steps: list[tuple[str | None, dict[str, float] | None, float]]) -> list[tuple[dict, list[tuple[float, int]], str]]:
    """SYS-02 on the ESP32-S3. Each step sends an order and a control of the plant, waits `seconds` of the
    program's lines, and gives back the plant's state, the program's (rpm, count) lines and its text."""
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/SYS-02").json()["files"]
    # the program is told which encoder it has: pulses per turn
    source["main.cpp"] = source["main.cpp"].replace("374L * 4", f"{int(options.get('ppr', 374))}L * 4")
    build = client.post("/api/build", json={"board": board, "lab": "SYS-02", "files": source}).json()
    assert build["ok"], build["log"][-2000:]
    line = re.compile(r"pid: \S+ (-?[\d.]+) -?[\d.]+ n=(-?\d+)\r?\n")
    out = []
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "system", "model": "encoder-motor", "pins": ENCODER_PINS, "options": options}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        for order, values, seconds in steps:
            if order:
                ws.send_text(json.dumps({"v": 1, "type": "serial", "data": f"{order}\n"}))
            if values:
                ws.send_text(json.dumps({"v": 1, "type": "device-input", "id": "system", "values": values}))
            seen = _collect(ws, lambda seen: len(line.findall(_serial(seen))) >= seconds * 10, limit=20000)
            out.append(((_states(seen) or [{}])[-1], [(float(r), int(n)) for r, n in line.findall(_serial(seen))], _serial(seen)))
    return out


# C3.4: SYS-02 on the ESP32-S3, with the Uno's criteria (packages/sim-core/src/systems/labs.test.ts): the PID
# holds the speed, under a load and backwards; and once it stops, the program counted every edge there was.
@docker
def test_sys02_holds_the_speed_and_counts_every_edge_inside_qemu():
    run, loaded, back, still = _sys02({}, [(None, None, 2), (None, {"load": 0.35}, 1.6), ("sp -60", None, 1.6), ("stop", None, 3)])
    assert abs(run[1][-1][0] - 100) < 3 and max(r for r, _ in run[1]) < 125
    assert abs(loaded[1][-1][0] - 100) < 3 and loaded[0]["load"] == 0.35
    assert "ok sp -60" in back[2] and abs(back[1][-1][0] + 60) < 3
    print(run[1][-1], loaded[1][-1], back[1][-1], still[1][-1], still[0])
    assert still[0]["edges"] > 8000
    assert still[1][-1][1] == still[0]["count"]


# How many edges a second the ESP32-S3's program counts without losing one, measured (docs/emulacion.md): a
# finer encoder on the same shaft at full speed, 200 rpm.
@docker
def test_sys02_edge_rate_the_esp32s3_follows():
    lost = {}
    for ppr in (3740, 7480, 9000, 10500):
        full, still = _sys02({"ppr": ppr}, [("sp 3000", None, 1.5), ("stop", None, 3)])
        rate = round(200 / 60 * ppr * 4)
        lost[rate] = still[0]["count"] - still[1][-1][1]
        print(rate, still[0], still[1][-1])
    print("edges/s: lost", lost)
    assert (lost[49867], lost[99733], lost[120000]) == (0, 0, 0)


# C3.5: SEN-06, the block firmlab-sdcard as it is (ESP-IDF's sdspi with DMA, FatFs), on the virtual microSD:
# it mounts it, writes ten lines, and after a reset appends ten more without a second header.
@docker
def test_sen06_logs_to_the_microsd_and_the_card_survives_a_reset():
    board = "esp32-s3-devkitc1"
    source = client.get(f"/api/build/labs/{board}/SEN-06").json()["files"]
    build = client.post("/api/build", json={"board": board, "lab": "SEN-06", "files": source, "format": "bin"}).json()
    assert build["ok"], build["log"][-2000:]

    def files(seen) -> dict[str, dict]:
        told = [m["state"] for m in seen if m["type"] == "device" and m["id"] == "sd"]
        return {f["name"]: f for f in json.loads(told[-1]["files"])} if told else {}

    lines = [f"{seq},{21 + seq // 4}.{seq % 10}" for seq in range(10)]
    with _emulate() as ws:
        ws.send_text(json.dumps({"v": 1, "type": "device", "id": "sd", "model": "sd-card", "pins": {"CS": "10"}}))
        ws.send_text(json.dumps({"v": 1, "type": "load", "board": board, "format": "bin", "url": build["firmware"]}))
        assert ws.receive_json()["type"] == "ready"
        for runs in (1, 2):
            want = "\n".join(["seq,temperatura_c", *lines * runs, ""])
            seen = _collect(ws, lambda seen: base64.b64decode(files(seen).get("lecturas.csv", {}).get("base64", "")).decode() == want, limit=4000)
            print(_serial(seen)[-400:])
            assert "Name: FLAB1" in _serial(seen) and "Type: SDHC" in _serial(seen)
            assert files(seen)["lecturas.csv"]["size"] == len(want)
            ws.send_text(json.dumps({"v": 1, "type": "reset"}))


def _sta07(*changes: tuple[str, str]) -> str:
    source = client.get("/api/build/labs/nucleo-g474re/STA-07").json()["files"]["main.cpp"]
    for old, new in changes:
        assert source.count(old) == 1
        source = source.replace(old, new)
    build = client.post("/api/build", json={"board": "nucleo-g474re", "lab": "STA-07", "files": {"main.cpp": source}}).json()
    assert build["ok"], build["log"][-2000:]
    with _emulate() as ws:
        _load(ws, build)
        # The whole line: it may come in two pieces.
        return _serial(_collect(ws, lambda seen: re.search(r"enviadas 8 .*\n", _serial(seen)), limit=6000))


# C3.11: a frame goes from FDCAN1 to FDCAN2 through ST's HAL, the filter drops the other identifier, and what
# passes interrupts. Without bit times two frames in a row arrive at the same instant, and the HAL serves both in one
# interrupt: with the open filter the number of interrupts is not the one of a real bus, so it is not asserted.
@docker
def test_sta07_the_can_filter_lets_through_only_what_it_was_told():
    text = _sta07()
    assert "CAN listo" in text and "llega 0x120 dato 3" in text and "0x300" not in text
    assert "enviadas 8 recibidas 4 interrupciones 4" in text
    both = _sta07(("FILTER_MASK = 0x7F0", "FILTER_MASK = 0x000"))
    assert "llega 0x300 dato 3" in both and "enviadas 8 recibidas 8 " in both


# Línea P, P7.2: a library of the compile image, from the student's sketch. An image built before has none.
@docker
def test_a_sketch_can_include_a_library_of_the_image():
    old = subprocess.run([settings.DOCKER, "run", "--rm", "--network", "none", settings.BUILD_IMAGE, "test", "-d", labs.ARDUINO_LIBS], check=False).returncode
    if old:
        pytest.skip("la imagen de compilación es anterior a las librerías: make images")
    source = Path(__file__).resolve().parents[3] / "tools/arduino-libs/examples/ds18b20/main.cpp"
    for board in ("arduino-uno-r3", "esp32-s3-devkitc1"):
        build = client.post("/api/build", json={"board": board, "lab": "PROYECTO", "files": {"main.cpp": source.read_text(encoding="utf-8")}}).json()
        assert build["ok"], build["log"][-2000:]
