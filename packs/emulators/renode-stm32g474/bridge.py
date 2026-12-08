#!/usr/bin/env python3
"""Puente entre el runner (apps/runner) y Renode con la NUCLEO-G474RE, dentro del contenedor.

stdin/stdout: una línea JSON por mensaje, con la forma del protocolo de packages/sim-core
(src/protocol.ts) sin el campo `v`, que agrega el runner. Ver ../qemu-esp32s3/bridge.py.

Renode corre con la plataforma de este directorio (stm32g474.repl). USART2, el puerto COM virtual
del ST-LINK, sale por un socket TCP que solo existe dentro del contenedor (que no tiene red);
el botón B1 se maneja por el monitor de Renode y el LED LD2 (PA5) se lee de su log.

Uso: bridge.py <firmware.elf>
"""

from __future__ import annotations

import codecs
import json
import os
import re
import selectors
import socket
import struct
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
UART_PORT = 3456
MONITOR_PORT = 3457

PERIPHERALS = {
    "usart2": "ok",
    "gpio": "ok",
    "nvic": "ok",
    "rcc": "partial",
    "systick": "ok",
    "tim": "partial",
    "exti": "ok",
    "adc": "partial",
    "dac": "missing",
    "dma": "missing",
    "i2c": "partial",
    "lpuart1": "missing",
    "fdcan": "missing",
}

# Salidas que el log de Renode informa, con el nombre del pin en el pack de la placa.
LED_LINE = re.compile(r"gpioPort([A-G])\.(\w+): LED state changed to (True|False)")
LEDS = {("A", "ld2"): "PA5"}
# Canales de TIM2/3/4 (pwm_timer.py) -> su pin por defecto en la NUCLEO-G474RE (RM0440 y UM2505;
# un lab que remapee el canal a otro pin se verá en el pin por defecto). Reloj tras SystemClock_Config.
PWM_LINE = re.compile(r"(timer[234]): pwm ch(\d) psc=(\d+) arr=(\d+) ccr=(\d+) on=(\d)")
TIMER_PINS = {
    ("timer2", 1): "PA0", ("timer2", 2): "PA1", ("timer2", 3): "PB10", ("timer2", 4): "PB11",
    ("timer3", 1): "PA6", ("timer3", 2): "PA7", ("timer3", 3): "PB0", ("timer3", 4): "PB1",
    ("timer4", 1): "PB6", ("timer4", 2): "PB7", ("timer4", 3): "PB8", ("timer4", 4): "PB9",
}
TIMER_CLOCK = 170_000_000
# Entradas: pin del pack -> botón de Renode.
BUTTONS = {"PC13": "sysbus.gpioPortC.b1"}
# Entradas analógicas: pin del pack -> canal del ADC1 (PA0 = A0 = ADC1_IN1).
ANALOG = {"PA0": 1, "PA1": 2}
# Variables de los labs que el monitor muestra cuando cambian: los labs del handbook dejan su
# resultado en globales (`lab_adc_raw`, `lab_bme_id`…), como se ven en un depurador.
WATCH = ("lab_b1_presses", "lab_adc_raw", "lab_adc_errors", "lab_dma_mean", "lab_dma_overruns", "lab_bme_id", "lab_bme_errors")
WATCH_EVERY = 0.5
HEX_LINE = re.compile(r"^\s*(0x[0-9A-Fa-f]+)\s*$")
FATAL = re.compile(r"CPU abort|Unhandled exception|HardFault", re.IGNORECASE)


def elf_symbols(path: str, names: tuple[str, ...]) -> dict[str, tuple[int, int]]:
    """Dirección y tamaño de los objetos `names` en un ELF de 32 bits little-endian (el del lab)."""
    with open(path, "rb") as f:
        data = f.read()
    if data[:4] != b"\x7fELF" or data[4] != 1 or data[5] != 1:
        return {}
    shoff, = struct.unpack_from("<I", data, 0x20)
    shentsize, shnum = struct.unpack_from("<HH", data, 0x2E)
    sections = [struct.unpack_from("<IIIIIIIIII", data, shoff + i * shentsize) for i in range(shnum)]
    out: dict[str, tuple[int, int]] = {}
    for _name, kind, _flags, _addr, offset, size, link, _info, _align, entsize in sections:
        if kind != 2 or not entsize:  # SHT_SYMTAB
            continue
        strtab = sections[link]
        for i in range(size // entsize):
            st_name, value, st_size, _info2, _other, _shndx = struct.unpack_from("<IIIBBH", data, offset + i * entsize)
            start = strtab[4] + st_name
            name = data[start : data.index(b"\0", start)].decode(errors="replace")
            if name in names and st_size in (1, 2, 4):
                out[name] = (value, st_size)
    return out


# STM32L5_ADC.SetVoltage(voltage, channel) (Renode 1.17.1; el método se vio con el monitor, las unidades
# con el firmware de ST-22: tests/test_api.py).
ADC_UNITS_PER_VOLT = 1_000_000  # microvoltios: 1,65 V → 0x800 en 12 bits (medido)


def adc_command(channel: int, volts: float) -> str:
    """Un voltaje en un canal del ADC1, como comando del monitor de Renode (en mV)."""
    return f"sysbus.adc12 SetVoltage {round(max(0.0, min(volts, 3.3)) * ADC_UNITS_PER_VOLT)} {channel}\n"


# TIM2/TIM3/TIM4 (RM0440): Renode no saca a los pines la salida de sus timers. pwm_timer.py guarda los
# registros y escribe en el log la configuración de cada canal (1–4) cuando cambia; el puente la
# convierte en un pin PWM (TIMER_PINS). No cuenta ni interrumpe: alcanza para la HAL en PWM y para TIM2
# como disparo del ADC (que el modelo del ADC genera a 1 kHz por su cuenta). Renode busca el archivo
# de un PythonPeripheral solo por ruta absoluta: por eso se agregan aquí y no en el .repl.
TIMERS = {"timer2": 0x40000000, "timer3": 0x40000400, "timer4": 0x40000800}


def timers_description(folder: str = HERE) -> str:
    return "".join(
        f'{name}: Python.PythonPeripheral @ sysbus {address:#x} {{ size: 0x400; initable: true; filename: "{folder}/pwm_timer.py" }}\n'
        for name, address in TIMERS.items()
    )


def script(firmware: str) -> str:
    return "\n".join(
        [
            f"path add @{HERE}",
            'mach create "nucleo-g474re"',
            f"machine LoadPlatformDescription @{HERE}/stm32g474.repl",
            f'machine LoadPlatformDescriptionFromString """\n{timers_description()}"""',
            f"sysbus LoadELF @{firmware}",
            f'emulation CreateServerSocketTerminal {UART_PORT} "term" false',
            "connector Connect sysbus.usart2 term",
            "logLevel 3",
            "logLevel -1 sysbus.gpioPortA.ld2",
            "logLevel -1 sysbus.timer2",
            "logLevel -1 sysbus.timer3",
            "logLevel -1 sysbus.timer4",
            "start",
            "",
        ]
    )


def led_event(line: str) -> tuple[str, int] | None:
    """Una línea del log de Renode como (pin, nivel), si es un cambio de un LED conocido."""
    match = LED_LINE.search(line)
    if not match:
        return None
    pin = LEDS.get((match.group(1), match.group(2)))
    if pin is None:
        return None
    return pin, 1 if match.group(3) == "True" else 0


def pwm_event(line: str) -> tuple[str, dict[str, object]] | None:
    """Una línea del log de un timer como (pin, estado) del canal."""
    match = PWM_LINE.search(line)
    if not match:
        return None
    pin = TIMER_PINS.get((match.group(1), int(match.group(2))))
    if pin is None:
        return None
    psc, arr, ccr, on = (int(g) for g in match.groups()[2:])
    if not on:
        return pin, {"kind": "digital", "level": 0}
    period = arr + 1
    hz = round(TIMER_CLOCK / (psc + 1) / period, 1)
    return pin, {"kind": "pwm", "hz": hz, "duty": round(min(ccr, period) / period, 4)}


def pin_change(line: str) -> tuple[str, dict[str, object]] | None:
    """Una línea del log de Renode como (pin, estado), si informa una salida conocida."""
    led = led_event(line)
    if led is not None:
        return led[0], {"kind": "digital", "level": led[1]}
    return pwm_event(line)


def button_command(message: dict[str, object]) -> str | None:
    """Un mensaje `input` del protocolo como comando del monitor de Renode: un botón (0/1) o un
    voltaje en una entrada analógica."""
    pin = str(message.get("pin", ""))
    try:
        value = float(message["value"])  # type: ignore[arg-type]
    except (KeyError, ValueError):
        return None
    if pin in ANALOG:
        return adc_command(ANALOG[pin], value)
    target = BUTTONS.get(pin)
    if target is None:
        return None
    return f"{target} {'Press' if value >= 0.5 else 'Release'}\n"


def emit(message: dict[str, object]) -> None:
    sys.stdout.write(json.dumps(message, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def connect(port: int, timeout: float = 60.0) -> socket.socket:
    deadline = time.monotonic() + timeout
    while True:
        try:
            s = socket.create_connection(("127.0.0.1", port))
            s.setblocking(False)
            return s
        except OSError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.1)


class Session:
    def __init__(self, firmware: str) -> None:
        self.firmware = firmware
        self.proc: subprocess.Popen[bytes] | None = None
        self.uart: socket.socket | None = None
        self.monitor: socket.socket | None = None
        self.started = 0.0
        self.sent: dict[str, dict[str, object]] = {}
        self.watch = elf_symbols(firmware, WATCH)
        self.values: dict[str, int] = {}
        self.asked: list[str] = []
        self.asked_at = 0.0
        self.monitor_buffer = b""
        self.next_watch = 0.0

    def start(self) -> None:
        path = "/tmp/session.resc"
        with open(path, "w") as f:
            f.write(script(self.firmware))
        self.proc = subprocess.Popen(
            ["renode", "--disable-gui", "--plain", "-P", str(MONITOR_PORT), "-e", f"include @{path}"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        assert self.proc.stdout is not None
        os.set_blocking(self.proc.stdout.fileno(), False)
        self.uart = connect(UART_PORT)
        self.monitor = connect(MONITOR_PORT)
        self.sent = {}
        self.values, self.asked, self.monitor_buffer = {}, [], b""
        self.started = time.monotonic()
        self.next_watch = time.monotonic() + 1.0

    def poll_watch(self) -> None:
        """Pide al monitor el valor de cada variable vigilada (una lectura por variable)."""
        if self.asked and time.monotonic() - self.asked_at > 2.0:
            # A read Renode answered with an error, not a value: ask again from scratch.
            self.asked = []
        if self.monitor is None or self.asked or time.monotonic() < self.next_watch:
            return
        self.next_watch = time.monotonic() + WATCH_EVERY
        self.asked_at = time.monotonic()
        for name, (address, size) in self.watch.items():
            verb = {1: "ReadByte", 2: "ReadWord", 4: "ReadDoubleWord"}[size]
            self.monitor.sendall(f"sysbus {verb} 0x{address:08X}\n".encode())
            self.asked.append(name)

    def monitor_lines(self, data: bytes) -> list[str]:
        """Las respuestas del monitor a las lecturas pedidas, como líneas `[watch] nombre = valor`
        para el monitor serie cuando el valor cambia."""
        self.monitor_buffer += data
        *lines, self.monitor_buffer = self.monitor_buffer.split(b"\n")
        out = []
        for raw in lines:
            match = HEX_LINE.match(re.sub(r"\x1b\[[0-9;]*m", "", raw.decode(errors="replace")))
            if not match or not self.asked:
                continue
            name = self.asked.pop(0)
            value = int(match.group(1), 16)
            if self.values.get(name) != value:
                self.values[name] = value
                out.append(f"[watch] {name} = {value} (0x{value:X})\r\n")
        return out

    def stop(self) -> None:
        for s in (self.uart, self.monitor):
            if s is not None:
                s.close()
        self.uart = self.monitor = None
        if self.proc is not None:
            self.proc.kill()
            self.proc.wait()
            self.proc = None

    def at(self) -> float:
        return round((time.monotonic() - self.started) * 1000, 3)


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    session = Session(sys.argv[1])
    session.start()
    emit({"type": "ready", "engine": "renode-stm32g474", "peripherals": PERIPHERALS})

    sel = selectors.DefaultSelector()

    def register() -> None:
        assert session.uart and session.monitor and session.proc and session.proc.stdout
        sel.register(session.uart, selectors.EVENT_READ, "uart")
        sel.register(session.monitor, selectors.EVENT_READ, "monitor")
        sel.register(session.proc.stdout, selectors.EVENT_READ, "log")

    def unregister() -> None:
        for s in (session.uart, session.monitor, session.proc.stdout if session.proc else None):
            if s is not None:
                sel.unregister(s)

    register()
    sel.register(sys.stdin.buffer, selectors.EVENT_READ, "stdin")
    stdin_buffer = b""
    log_buffer = b""
    decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    # La salida serie llega de a pocos bytes: se junta hasta 20 ms (o 2 KB) en un mensaje.
    pending: list[str] = []
    pending_at: float | None = None
    while True:
        if session.proc is not None and session.proc.poll() is not None:
            emit({"type": "status", "state": "halted", "reason": "renode exited"})
            return 0
        if pending and (sum(map(len, pending)) >= 2048 or session.at() - (pending_at or 0) >= 20):
            emit({"type": "serial", "data": "".join(pending), "at": pending_at})
            pending, pending_at = [], None
        session.poll_watch()
        for key, _ in sel.select(timeout=0.01 if pending else 0.25):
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
                    if kind == "serial" and session.uart is not None:
                        session.uart.sendall(str(message.get("data", "")).encode())
                    elif kind == "input" and session.monitor is not None:
                        command = button_command(message)
                        if command:
                            session.monitor.sendall(command.encode())
                    elif kind == "reset":
                        unregister()
                        session.stop()
                        session.start()
                        register()
                        log_buffer = b""
                        emit({"type": "status", "state": "running"})
                continue
            if key.data == "log":
                data = os.read(key.fileobj.fileno(), 65536)  # type: ignore[union-attr]
                if not data:
                    continue
                log_buffer += data
                *lines, log_buffer = log_buffer.split(b"\n")
                for raw in lines:
                    line = raw.decode(errors="replace")
                    change = pin_change(line)
                    if change is not None:
                        pin, state = change
                        # Un pin que todavía no dejó su nivel de reset no se informa: CubeMX
                        # configura TIM3 aunque el lab nunca arranque su PWM (ST-26).
                        untouched = pin not in session.sent and state == {"kind": "digital", "level": 0}
                        if session.sent.get(pin) != state and not untouched:
                            session.sent[pin] = state
                            emit({"type": "pin", "pin": pin, "state": state, "at": session.at()})
                    elif FATAL.search(line):
                        emit({"type": "status", "state": "halted", "reason": line.strip()[-300:]})
                continue
            sock: socket.socket = key.fileobj  # type: ignore[assignment]
            try:
                data = sock.recv(65536)
            except BlockingIOError:
                continue
            if key.data == "uart" and data:
                text = decoder.decode(data)
                if text:
                    pending.append(text)
                    if pending_at is None:
                        pending_at = session.at()
            elif key.data == "monitor" and data:
                # Del monitor solo interesan las respuestas a las variables vigiladas.
                for text in session.monitor_lines(data):
                    pending.append(text)
                    if pending_at is None:
                        pending_at = session.at()


if __name__ == "__main__":
    sys.exit(main())
