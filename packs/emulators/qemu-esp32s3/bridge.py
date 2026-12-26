#!/usr/bin/env python3
"""Puente entre el runner (apps/runner) y qemu-esp32s3-edu, dentro del contenedor del emulador.

stdin/stdout: una línea JSON por mensaje, con la forma del protocolo de packages/sim-core
(src/protocol.ts) sin el campo `v`, que agrega el runner.

    entrada:  {"type":"serial","data":"..."} | {"type":"input","pin":"0","value":0} | {"type":"reset"}
    salida:   {"type":"ready",...} | {"type":"serial",...} | {"type":"pin",...} | {"type":"status",...}

QEMU expone dos sockets Unix: la consola (UART0) y el chardev "edu" del parche, que informa en JSON
los cambios de GPIO, LEDC y RMT con el tiempo virtual. Este archivo los traduce a estados de pin:
un pin ruteado a un canal LEDC es PWM, uno ruteado a RMT es un LED WS2812 (rgb), y uno de GPIO
simple es digital. Solo usa la biblioteca estándar (la imagen trae python3 y, desde la Etapa 27,
node).

Etapa 27: los sensores. Si el contenedor tiene node y el TypeScript de sim-core en /simcore (lo
monta el runner), el puente arranca el servidor de dispositivos (devices/server.ts) con los
sensores de la placa ($FIRMLAB_BOARD) y QEMU le habla por el chardev "edudev": cada transacción
I²C del firmware va a los modelos de sim-core con el tiempo virtual. QEMU corre con
-icount shift=2,sleep=off (4 ns por instrucción, cerca de los 240 MHz del S3): la corrida es
determinista y el servidor la acompasa al reloj de pared (--pace). Los mensajes `timing` e `i2c`
de la página van al servidor; su `i2c-log` y su `speed` vuelven a la página. Etapa 27.4: también
el SPI (GPSPI2 y GPSPI3 del parche): `device-input` va al servidor (la tarjeta en el RC522, los
voltios del MCP3008) y `spi-log`, `display` (el cuadro de la pantalla) y `device` vuelven.

Uso: bridge.py <firmware.factory.bin>
"""

from __future__ import annotations

import codecs
import json
import math
import mmap
import os
import re
import select
import selectors
import shutil
import socket
import struct
import subprocess
import sys
import time
from dataclasses import dataclass, field

FLASH_SIZE = 16 * 1024 * 1024
# Señales de la matriz GPIO del ESP32-S3 (soc/gpio_sig_map.h).
LEDC_SIG_FIRST = 73  # LEDC_LS_SIG_OUT0_IDX .. OUT7 = 80
RMT_SIG_FIRST = 81  # RMT_SIG_OUT0_IDX .. OUT3 = 84
SIG_GPIO = 256  # SIG_GPIO_OUT_IDX: el pin lo maneja el registro OUT
# Reloj de los timers LEDC según LEDC_CONF.apb_clk_sel (TRM del ESP32-S3, cap. LED PWM).
LEDC_CLOCKS = {1: 80_000_000, 2: 17_500_000, 3: 40_000_000}

# Lo que este emulador hace con cada periférico (se anuncia al cargar; coincide con el pack).
PERIPHERALS = {
    "uart": "ok",
    "timers": "ok",
    "freertos": "ok",
    "gpio": "ok",
    "ledc": "ok",
    "rmt": "partial",
    "psram-octal": "missing",
    "spi": "ok",
    "i2c": "ok",
    # Lecturas sueltas (analogRead, adc_oneshot), de un conversor ideal; no las continuas por DMA.
    "adc": "partial",
    "wifi": "missing",
    "ble": "missing",
}


@dataclass
class PinModel:
    """Lo que el firmware configuró en la matriz GPIO, y lo último que se informó de cada pin."""

    out: int = 0
    enable: int = 0
    signals: dict[int, int] = field(default_factory=dict)
    ledc: dict[int, dict[str, int]] = field(default_factory=dict)
    rmt: dict[int, tuple[int, int, int]] = field(default_factory=dict)
    sent: dict[str, dict[str, object]] = field(default_factory=dict)

    def state(self, pin: int) -> dict[str, object] | None:
        """El estado visible del pin, o None si el firmware no lo usa como salida."""
        sig = self.signals.get(pin, SIG_GPIO)
        if LEDC_SIG_FIRST <= sig < LEDC_SIG_FIRST + 8:
            ch = self.ledc.get(sig - LEDC_SIG_FIRST)
            if ch is None:
                return None
            return ledc_state(ch)
        if RMT_SIG_FIRST <= sig < RMT_SIG_FIRST + 4:
            colour = self.rmt.get(sig - RMT_SIG_FIRST)
            if colour is None:
                return None
            r, g, b = colour
            return {"kind": "rgb", "r": r, "g": g, "b": b}
        if sig == SIG_GPIO and self.enable >> pin & 1:
            return {"kind": "digital", "level": self.out >> pin & 1}
        return None

    def apply(self, event: dict[str, object]) -> list[int]:
        """Aplica un evento del chardev edu; devuelve los pines que pueden haber cambiado."""
        kind = event.get("t")
        if kind == "gpio":
            out, enable = int(event["out"]), int(event["en"])  # type: ignore[arg-type]
            changed = (out ^ self.out) | (enable ^ self.enable)
            self.out, self.enable = out, enable
            return [p for p in range(49) if changed >> p & 1]
        if kind == "sig":
            pin, sig = int(event["pin"]), int(event["sig"])  # type: ignore[arg-type]
            self.signals[pin] = sig
            return [pin]
        if kind == "ledc":
            ch = int(event["ch"])  # type: ignore[arg-type]
            self.ledc[ch] = {k: int(event.get(k, 0)) for k in ("duty", "res", "on", "div", "clk")}  # type: ignore[arg-type]
            return self.pins_with(LEDC_SIG_FIRST + ch)
        if kind == "rmt":
            ch = int(event["ch"])  # type: ignore[arg-type]
            colour = ws2812_colour(str(event.get("hex", "")), int(event.get("bits", 0)))  # type: ignore[arg-type]
            if colour is None:
                return []
            self.rmt[ch] = colour
            return self.pins_with(RMT_SIG_FIRST + ch)
        return []

    def pins_with(self, sig: int) -> list[int]:
        return [pin for pin, s in self.signals.items() if s == sig]

    def changes(self, event: dict[str, object]) -> list[tuple[str, dict[str, object]]]:
        """Los pines cuyo estado visible cambió con este evento (sin repetir lo ya informado)."""
        out: list[tuple[str, dict[str, object]]] = []
        for pin in self.apply(event):
            state = self.state(pin)
            name = str(pin)
            if state is None or self.sent.get(name) == state:
                continue
            self.sent[name] = state
            out.append((name, state))
        return out


def ledc_state(ch: dict[str, int]) -> dict[str, object]:
    """Un canal LEDC como PWM: duty 0..1 y frecuencia del timer (reloj / divisor / 2^res)."""
    res = ch.get("res", 0)
    if not ch.get("on") or res == 0:
        return {"kind": "digital", "level": 0}
    steps = 1 << res
    duty = min(ch.get("duty", 0), steps) / steps
    div = ch.get("div", 0) / 256  # divisor en punto fijo 10.8
    clock = LEDC_CLOCKS.get(ch.get("clk", 1), 80_000_000)
    hz = round(clock / div / steps, 1) if div >= 1 else 0
    return {"kind": "pwm", "hz": hz, "duty": round(duty, 4)}


def ws2812_colour(hex_bits: str, bits: int) -> tuple[int, int, int] | None:
    """Los primeros 24 bits de una trama WS2812 están en orden G, R, B."""
    if bits < 24 or len(hex_bits) < 6:
        return None
    value = int(hex_bits[:6], 16)
    g, r, b = value >> 16 & 0xFF, value >> 8 & 0xFF, value & 0xFF
    return r, g, b


def pin_input(message: dict[str, object]) -> bytes | None:
    """Un mensaje `input` del protocolo como líneas del chardev edu: "gpio <pin> <0|1>" y, en los pines
    del ADC1 y el ADC2 (GPIO1 a GPIO20), también "adc <pin> <mV>"."""
    try:
        pin = int(str(message["pin"]))
        value = float(message["value"])  # type: ignore[arg-type]
    except (KeyError, TypeError, ValueError):
        return None
    if not 0 <= pin < 49 or not math.isfinite(value):
        return None
    line = f"gpio {pin} {int(value >= 0.5)}\n"
    if 1 <= pin <= 20:
        line += f"adc {pin} {round(max(0.0, min(value, 3.3)) * 1000)}\n"
    return line.encode()


def adc_input(message: dict[str, object]) -> bytes | None:
    """La tensión que una pieza del servidor de dispositivos pone en un pin del ADC (línea P, P6)."""
    pin, mv = message.get("pin"), message.get("mv")
    if not isinstance(pin, int) or not isinstance(mv, int) or not 1 <= pin <= 20 or not 0 <= mv <= 3300:
        return None
    return f"adc {pin} {mv}\n".encode()


def efuses() -> bytes:
    """Los eFuses de un chip con el ADC calibrado de fábrica: sin ellos `analogReadMilliVolts` da 0.

    Dicen cuánto lee cada atenuación con 850 mV, que en este conversor ideal es una regla de tres sobre
    su escala completa (la tabla `full_scale` del parche 0003). Cada campo guarda la diferencia con el de
    la atenuación siguiente, como la decodifica `esp_efuse_rtc_calib_get_cal_voltage` de ESP-IDF; las
    posiciones son las de `soc/efuse_reg.h`."""
    d0, d1, d2, d3 = (round(850 * 4095 / full) for full in (950, 1250, 1750, 3100))
    words = [0] * 86  # del bloque 0 al 10
    words[16] = 1  # BLK_VERSION_MAJOR
    part = (d0 - d1 - 800) << 9 | (d1 - d2 - 700) << 17 | (d2 - d3 - 800) << 25 | (d3 - 900) << 33
    # El ADC2 se guarda como la diferencia con el ADC1; estos valores dicen que son iguales.
    part |= 40 << 41 | 10 << 49 | 20 << 56
    words[18], words[19] = part & 0xFFFFFFFF, part >> 32
    words[11] = 15 << 26
    return struct.pack("<86I", *words)


DEVICE_SERVER = "/simcore/devices/server.ts"
# 4 ns por instrucción (250 MIPS virtuales, cerca de los 240 MHz del ESP32-S3); sleep=off: el reloj
# virtual solo avanza con las instrucciones, así que dos corridas dan el mismo registro.
ICOUNT = "shift=2,sleep=off"


def devices_available() -> bool:
    return shutil.which("node") is not None and os.path.isfile(DEVICE_SERVER)


def has_adc() -> bool:
    """Si este QEMU trae el ADC del parche 0003: el puente se monta del repo y la imagen puede ser anterior."""
    qemu = shutil.which("qemu-system-xtensa")
    if qemu is None:
        return False
    with open(qemu, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as binary:
        return binary.find(b"esp32s3.edu-adc") >= 0


# C3.2: UART1, el puerto que un proyecto une con otra placa. Su velocidad se lee de sus registros por el
# monitor de QEMU: CLKDIV, CONF0 y CLK_CONF (TRM del ESP32-S3, capítulo UART).
UART1 = 0x60010000
UART1_READS = {UART1 + 0x14: "clkdiv", UART1 + 0x20: "conf0", UART1 + 0x78: "clk"}
XP_LINE = re.compile(r"^([0-9a-fA-F]{8,16}): 0x([0-9a-fA-F]{8})\s*$")
CLKDIV_RESET = 0x2B6
NO_CLK_CONF = 0x15122500  # lo que contesta un QEMU anterior al parche 0004
UART_WATCH = 0.2
UART_BATCH = 2048


def uart_config(clkdiv: int, conf0: int, clk: int) -> dict[str, object] | None:
    """La configuración del puerto, o None si el programa todavía no lo abrió."""
    div = ((clkdiv & 0xFFF) << 4) + (clkdiv >> 20 & 0xF)
    if clkdiv == CLKDIV_RESET or not div or clk == NO_CLK_CONF:
        return None
    clock = 80_000_000 if clk >> 20 & 3 == 1 else 40_000_000
    return {
        "baud": round(clock * 16 / (div * ((clk >> 12 & 0xFF) + 1))),
        "dataBits": 5 + (conf0 >> 2 & 3),
        "parity": ("odd" if conf0 & 1 else "even") if conf0 & 2 else "none",
        "stopBits": 2 if conf0 >> 4 & 3 == 3 else 1,
    }


def capabilities(devices: bool) -> dict[str, object]:
    """Línea T, T1.3: qué puede hacer la página con el tiempo. El servidor de dispositivos retiene sus
    respuestas y con ellas a QEMU: sin él, QEMU corre libre y no hay pausa ni ritmo.

    La velocidad de UART0 no se informa: el puente solo lee los registros de UART1 (C3.2)."""
    return {"type": "capabilities", "pause": devices, "rate": {"min": 0.1, "max": 4} if devices else None, "uartConfig": False}


OUTBOX_MAX = 65536


class Outbox:
    """C3.12: lo que va hacia un puerto serie del emulador. El socket no es bloqueante y se llena: en pausa, o si el
    programa no lee, bastan unos 280 mensajes cortos, porque el kernel cobra por mensaje. Lo que no cabe espera aquí."""

    def __init__(self) -> None:
        self.data = bytearray()

    def add(self, data: bytes) -> None:
        self.data += data[: max(0, OUTBOX_MAX - len(self.data))]

    def pump(self, to: socket.socket | None) -> None:
        while self.data and to is not None:
            try:
                sent = to.send(self.data[:4096])
            except OSError:  # lleno (BlockingIOError) o el emulador se va: el bucle ve su salida
                return
            del self.data[:sent]


def wire_bytes(message: dict[str, object]) -> bytes:
    """Los bytes de un `uart-rx`; vacío si no son una lista de bytes."""
    data = message.get("bytes")
    if not isinstance(data, list) or not all(type(b) is int and 0 <= b <= 255 for b in data):
        return b""
    return bytes(data)


def emit(message: dict[str, object]) -> None:
    sys.stdout.write(json.dumps(message, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def connect(path: str, timeout: float = 20.0) -> socket.socket:
    deadline = time.monotonic() + timeout
    while True:
        try:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            s.connect(path)
            s.setblocking(False)
            return s
        except OSError:
            s.close()
            if time.monotonic() > deadline:
                raise
            time.sleep(0.05)


class Session:
    def __init__(self, firmware: str) -> None:
        self.firmware = firmware
        self.work = "/tmp/qemu"
        self.proc: subprocess.Popen[bytes] | None = None
        self.serial: socket.socket | None = None
        self.edu: socket.socket | None = None
        self.model = PinModel()
        self.started = 0.0
        self.edu_buffer = b""
        self.devices: subprocess.Popen[bytes] | None = None
        self.mode = "real"
        self.sensor_values: dict[tuple[str, int], bytes] = {}
        self.inputs: dict[str, bytes] = {}
        self.uart1: socket.socket | None = None
        self.to_serial, self.to_uart1 = Outbox(), Outbox()
        self.monitor: socket.socket | None = None
        self.monitor_buffer = b""
        self.wired = False  # la página unió UART1 con otra placa; sobrevive a un reinicio
        self.uart_read: dict[str, int] = {}
        self.uart_sent: dict[str, object] | None = None
        self.uart_out: list[int] = []
        self.uart_from = 0.0
        self.next_uart = 0.0

    def start_devices(self, socket_path: str) -> bool:
        """El servidor de dispositivos; True cuando escucha en `socket_path`."""
        if not devices_available():
            return False
        board = os.environ.get("FIRMLAB_BOARD", "esp32-s3-devkitc1")
        self.devices = subprocess.Popen(
            ["node", DEVICE_SERVER, "--socket", socket_path, "--board", board, "--mode", self.mode, "--pace"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        assert self.devices.stdout is not None
        line = self.devices.stdout.readline()  # {"type":"devices","ready":true,...}
        if b'"ready":true' not in line:
            self.devices.kill()
            self.devices = None
            return False
        # Lo que la página ya fijó (valores de los sensores) sobrevive a un reinicio de la placa.
        for message in self.sensor_values.values():
            self.to_devices(message)
        return True

    def to_devices(self, line: bytes) -> None:
        if self.devices is not None and self.devices.stdin is not None:
            try:
                self.devices.stdin.write(line)
                self.devices.stdin.flush()
            except OSError:
                pass

    def start(self) -> None:
        os.makedirs(self.work, exist_ok=True)
        flash = os.path.join(self.work, "flash.bin")
        shutil.copyfile(self.firmware, flash)
        with open(flash, "r+b") as f:
            f.truncate(FLASH_SIZE)
        efuse = os.path.join(self.work, "efuse.bin")
        with open(efuse, "wb") as f:
            f.write(efuses())
        serial_path, edu_path, dev_path = (os.path.join(self.work, n) for n in ("serial.sock", "edu.sock", "dev.sock"))
        uart1_path, monitor_path = (os.path.join(self.work, n) for n in ("uart1.sock", "monitor.sock"))
        for path in (serial_path, edu_path, uart1_path, monitor_path):
            if os.path.exists(path):
                os.unlink(path)
        devices = self.start_devices(dev_path)
        extra = ["-icount", ICOUNT, "-chardev", f"socket,id=edudev,path={dev_path}"] if devices else []
        # wait=on: QEMU no arranca la CPU hasta que el puente se conecta (no se pierde el arranque).
        self.proc = subprocess.Popen(
            [
                "qemu-system-xtensa",
                "-machine", "esp32s3",
                "-display", "none",
                "-chardev", f"socket,id=mon,path={monitor_path},server=on,wait=off",
                "-mon", "chardev=mon,mode=readline",
                "-drive", f"file={flash},if=mtd,format=raw",
                "-drive", f"file={efuse},if=none,format=raw,id=efuse",
                "-global", "driver=nvram.esp32s3.efuse,property=drive,value=efuse",
                # Los strapping de una placa que arranca de su flash: GPIO0 = 1 (bit 3) y GPIO46 = 0 (bit 2);
                # el valor de fábrica de QEMU (0x4) los pone al revés y el programa que los lee se confunde.
                "-global", "driver=esp32s3.gpio,property=strap_mode,value=8",
                "-chardev", f"socket,id=con,path={serial_path},server=on,wait=on",
                "-serial", "chardev:con",
                "-chardev", f"socket,id=uart1,path={uart1_path},server=on,wait=on",
                "-serial", "chardev:uart1",
                "-chardev", f"socket,id=edu,path={edu_path},server=on,wait=on",
                *extra,
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        # En el orden de los -chardev: con wait=on, QEMU espera a cada uno antes de abrir el siguiente.
        self.serial = connect(serial_path)
        self.uart1 = connect(uart1_path)
        self.edu = connect(edu_path)
        self.monitor = connect(monitor_path)
        self.monitor_buffer = b""
        self.uart_read, self.uart_sent, self.uart_out = {}, None, []
        self.next_uart = 0.0
        # Un potenciómetro no se mueve porque la placa se reinicie.
        for command in self.inputs.values():
            self.edu.sendall(command)
        self.model = PinModel()
        self.edu_buffer = b""
        self.started = time.monotonic()

    def stop(self) -> None:
        self.to_serial, self.to_uart1 = Outbox(), Outbox()
        for s in (self.serial, self.edu, self.uart1, self.monitor):
            if s is not None:
                s.close()
        self.serial = self.edu = self.uart1 = self.monitor = None
        if self.proc is not None:
            self.proc.kill()
            self.proc.wait()
            self.proc = None
        if self.devices is not None:
            # C3.14: con SIGTERM el servidor guarda la microSD antes de irse
            self.devices.terminate()
            try:
                self.devices.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.devices.kill()
                self.devices.wait()
            self.devices = None

    def at(self) -> float:
        return round((time.monotonic() - self.started) * 1000, 3)

    def ask_uart(self) -> None:
        assert self.monitor is not None
        self.monitor.sendall("".join(f"xp /1wx {address:#x}\n" for address in UART1_READS).encode())

    def on_monitor(self, data: bytes) -> bool:
        """Las respuestas del monitor; True cuando llegó la última de una ronda."""
        self.monitor_buffer += data
        *lines, self.monitor_buffer = self.monitor_buffer.split(b"\n")
        done = False
        for raw in lines:
            match = XP_LINE.match(raw.decode(errors="replace").strip())
            name = UART1_READS.get(int(match[1], 16)) if match else None
            if match and name:
                self.uart_read[name] = int(match[2], 16)
                done = done or name == "clk"
        return done

    def report_uart(self) -> None:
        config = uart_config(self.uart_read["clkdiv"], self.uart_read["conf0"], self.uart_read["clk"])
        if self.wired and config is not None and config != self.uart_sent:
            self.uart_sent = config
            emit({"type": "uart-config", "port": "uart1", **config, "at": self.at()})

    def has_uart1(self) -> bool:
        """Si este QEMU dice la velocidad de UART1 (parche 0004). Se pregunta una vez, al arrancar."""
        assert self.monitor is not None
        self.ask_uart()
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if select.select([self.monitor], [], [], 0.2)[0] and self.on_monitor(self.monitor.recv(65536)):
                return self.uart_read["clk"] != NO_CLK_CONF
        return False

    def poll_uart(self) -> None:
        """Con el puerto unido: su configuración, y lo que mandó cuando la página ya la conoce."""
        if not self.wired or self.monitor is None:
            return
        now = time.monotonic()
        if now >= self.next_uart:
            self.next_uart = now + UART_WATCH
            self.ask_uart()
        if self.uart_out and self.uart_sent and (len(self.uart_out) >= UART_BATCH or now - self.uart_from >= 0.02):
            for i in range(0, len(self.uart_out), UART_BATCH):
                emit({"type": "uart-tx", "port": "uart1", "bytes": self.uart_out[i : i + UART_BATCH], "at": self.at()})
            self.uart_out = []

    def on_uart1(self, data: bytes) -> None:
        if not self.wired:
            return
        if not self.uart_out:
            self.uart_from = time.monotonic()
            if self.uart_sent is None:
                self.next_uart = 0.0  # habla y no se sabe a qué velocidad: se pregunta ya
        self.uart_out += data

    def on_edu(self, data: bytes) -> None:
        self.edu_buffer += data
        *lines, self.edu_buffer = self.edu_buffer.split(b"\n")
        for line in lines:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            at = round(int(event.get("ns", 0)) / 1e6, 3)
            for pin, state in self.model.changes(event):
                emit({"type": "pin", "pin": pin, "state": state, "at": at})


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    session = Session(sys.argv[1])
    session.start()
    peripherals = dict(PERIPHERALS)
    if not has_adc():
        peripherals["adc"] = "missing"
    peripherals["uart1"] = "ok" if session.has_uart1() else "missing"
    if session.devices is None:
        peripherals["i2c"] = peripherals["spi"] = "missing"
    emit({"type": "ready", "engine": "qemu-esp32s3-edu", "peripherals": peripherals})
    emit(capabilities(session.devices is not None))

    sel = selectors.DefaultSelector()

    def register() -> None:
        assert session.serial and session.edu and session.uart1 and session.monitor
        sel.register(session.serial, selectors.EVENT_READ, "serial")
        sel.register(session.uart1, selectors.EVENT_READ, "uart1")
        sel.register(session.monitor, selectors.EVENT_READ, "monitor")
        sel.register(session.edu, selectors.EVENT_READ, "edu")
        if session.devices is not None and session.devices.stdout is not None:
            sel.register(session.devices.stdout, selectors.EVENT_READ, "devices")

    def unregister() -> None:
        for s in (session.serial, session.edu, session.uart1, session.monitor):
            if s is not None:
                sel.unregister(s)
        if session.devices is not None and session.devices.stdout is not None:
            try:
                sel.unregister(session.devices.stdout)
            except KeyError:  # ya se había ido (el servidor terminó)
                pass

    register()
    sel.register(sys.stdin.buffer, selectors.EVENT_READ, "stdin")
    stdin_buffer = b""
    devices_buffer = b""
    # UTF-8 partido entre dos lecturas: el decodificador incremental guarda la cola incompleta.
    decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    # La salida serie llega de a pocos bytes: se junta hasta 20 ms (o 2 KB) en un mensaje.
    pending: list[str] = []
    pending_at: float | None = None
    while True:
        if session.proc is not None and session.proc.poll() is not None:
            err = session.proc.stderr.read().decode(errors="replace") if session.proc.stderr else ""
            emit({"type": "status", "state": "halted", "reason": err.strip()[-300:] or "qemu exited"})
            return 0
        if pending and (sum(map(len, pending)) >= 2048 or session.at() - (pending_at or 0) >= 20):
            emit({"type": "serial", "data": "".join(pending), "at": pending_at})
            pending, pending_at = [], None
        session.poll_uart()
        session.to_serial.pump(session.serial)
        session.to_uart1.pump(session.uart1)
        for key, _ in sel.select(timeout=0.01 if pending or session.uart_out or session.to_serial.data or session.to_uart1.data else UART_WATCH if session.wired else 0.5):
            if key.data == "stdin":
                chunk = os.read(sys.stdin.fileno(), 65536)
                if not chunk:
                    session.stop()
                    return 0
                stdin_buffer += chunk
                *lines, stdin_buffer = stdin_buffer.split(b"\n")
                for line in lines:
                    try:
                        message = json.loads(line)
                    except ValueError:
                        continue
                    kind = message.get("type")
                    if kind == "serial" and session.serial is not None:
                        session.to_serial.add(str(message.get("data", "")).encode())
                    elif kind == "uart-open" and message.get("port") == "uart1":
                        session.wired, session.uart_sent, session.uart_out = message.get("on") is True, None, []
                    elif kind == "uart-rx" and message.get("port") == "uart1" and session.uart1 is not None:
                        # QEMU toma del socket lo que cabe en su FIFO, a la velocidad del puerto.
                        session.to_uart1.add(wire_bytes(message))
                    elif kind == "input" and session.edu is not None:
                        command = pin_input(message)
                        if command:
                            session.inputs[str(message["pin"])] = command
                            session.edu.sendall(command)
                    elif kind == "timing" and message.get("mode") in ("real", "ideal"):
                        session.mode = str(message["mode"])
                        session.to_devices(line + b"\n")
                    elif kind == "pace":
                        # Línea T, T1.3: queda para un reinicio, como los valores de los sensores.
                        session.sensor_values[("pace", 0)] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "i2c":
                        key = (str(message.get("model")), int(message.get("address", 0)))
                        session.sensor_values[key] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "device":
                        # C3.3: una pieza de un sistema junto a la placa; el servidor dice si la tiene.
                        session.sensor_values[("part", str(message.get("id")))] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "device-input":
                        # Etapa 27.4: a card on the RC522, the MCP3008's volts; kept for a reset.
                        session.sensor_values[("device", str(message.get("id")))] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "reset":
                        unregister()
                        session.stop()
                        session.start()
                        register()
                        emit({"type": "status", "state": "running"})
                continue
            if key.data == "devices":
                chunk = os.read(key.fileobj.fileno(), 65536)  # type: ignore[union-attr]
                if not chunk:
                    sel.unregister(key.fileobj)
                    continue
                devices_buffer += chunk
                *lines, devices_buffer = devices_buffer.split(b"\n")
                for line in lines:
                    try:
                        message = json.loads(line)
                    except ValueError:
                        continue
                    if message.get("type") == "volts":
                        command = adc_input(message)
                        if command and session.edu is not None:
                            session.edu.sendall(command)
                        continue
                    if message.get("type") in ("i2c-log", "speed", "spi-log", "display", "device"):
                        emit(message)
                continue
            sock: socket.socket = key.fileobj  # type: ignore[assignment]
            try:
                data = sock.recv(65536)
            except BlockingIOError:
                continue
            if not data:
                continue
            if key.data == "uart1":
                session.on_uart1(data)
            elif key.data == "monitor":
                if session.on_monitor(data):
                    session.report_uart()
            elif key.data == "serial":
                text = decoder.decode(data)
                if text:
                    pending.append(text)
                    if pending_at is None:
                        pending_at = session.at()
            else:
                session.on_edu(data)


if __name__ == "__main__":
    sys.exit(main())
