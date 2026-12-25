#!/usr/bin/env python3
"""Puente entre el runner (apps/runner) y Renode con la NUCLEO-G474RE, dentro del contenedor.

stdin/stdout: una línea JSON por mensaje, con la forma del protocolo de packages/sim-core
(src/protocol.ts) sin el campo `v`, que agrega el runner. Ver ../qemu-esp32s3/bridge.py.

Renode corre con la plataforma de este directorio (stm32g474.repl). USART2, el puerto COM virtual
del ST-LINK, sale por un socket TCP que solo existe dentro del contenedor (que no tiene red);
el botón B1 se maneja por el monitor de Renode y el LED LD2 (PA5) se lee de su log.

Etapa 27B: los sensores. Si el contenedor tiene node y el TypeScript de sim-core en /simcore, el
puente arranca el servidor de dispositivos (packages/sim-core/src/devices/server.ts) y I2C1 es el
controlador de FirmLabI2C.cs, que le pasa cada transacción con el tiempo virtual de Renode: los
mismos modelos que el ESP32-S3 en QEMU y que la página. Los mensajes `timing` e `i2c` van al
servidor; su `i2c-log` y su `speed` vuelven a la página. Sin servidor, el I²C del F7 de Renode con
su BME280 virtual. Etapa 27B.3: SPI1 es FirmLabSPI.cs, con la pantalla, el RC522 y el MCP3008;
`device-input` va al servidor y `spi-log`, `display` y `device` vuelven.

Uso: bridge.py <firmware.elf>
"""

from __future__ import annotations

import codecs
import json
import os
import re
import selectors
import shutil
import socket
import struct
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
UART_PORT = 3456
MONITOR_PORT = 3457
TIME_EVERY_MS = 10

PERIPHERALS = {
    "usart2": "ok",
    "usart1": "ok",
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
    "spi": "missing",
    "lpuart1": "missing",
    "fdcan": "partial",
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
# Línea T, T3.2: la configuración de USART2 se lee de Renode: su BaudRate (calculado de BRR y el reloj)
# y, de CR1 y CR2, los bits de datos (M0 bit 12, M1 bit 28), la paridad (PCE bit 10, PS bit 9), las
# paradas (STOP bits 13:12) y si está encendido (UE bit 0) (RM0440, registros USART_CR1 y USART_CR2).
UART_READS = {
    "@baud": "sysbus.usart2 BaudRate",
    "@cr1": "sysbus ReadDoubleWord 0x40004400",
    "@cr2": "sysbus ReadDoubleWord 0x40004404",
}
# C3.2: lo mismo de USART1 (0x40013800), solo mientras la página lo tiene unido a otra placa.
USART1_READS = {
    "@1baud": "sysbus.usart1 BaudRate",
    "@1cr1": "sysbus ReadDoubleWord 0x40013800",
    "@1cr2": "sysbus ReadDoubleWord 0x40013804",
}
USART1_PORT = UART_PORT + 1000
UART_BATCH = 2048


def uart_config(baud: int, cr1: int, cr2: int) -> dict[str, object] | None:
    """La configuración del puerto, o None si el firmware todavía no lo encendió."""
    if not cr1 & 1 or not 0 < baud < 100_000_000:
        return None
    parity = bool(cr1 >> 10 & 1)
    word = 7 if cr1 >> 28 & 1 else 9 if cr1 >> 12 & 1 else 8  # la palabra cuenta la paridad
    return {
        "baud": baud,
        "dataBits": word - (1 if parity else 0),
        "parity": ("odd" if cr1 >> 9 & 1 else "even") if parity else "none",
        "stopBits": 2 if cr2 >> 12 & 3 in (2, 3) else 1,
    }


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


DEVICE_SERVER = "/simcore/devices/server.ts"
# I2C1 en 0x40005400, eventos y errores en las IRQ 31 y 32 (RM0440, tabla 97).
I2C1_IRQS = "EventInterrupt -> nvic@31; ErrorInterrupt -> nvic@32"


def devices_available() -> bool:
    return shutil.which("node") is not None and os.path.isfile(DEVICE_SERVER)


def i2c_description(devices: bool) -> str:
    """I2C1 (y SPI1, Etapa 27B.3): los de FirmLab (bus 1 del servidor) o, sin servidor, el I²C del
    F7 con un BME280 y ningún SPI. SPI1 en 0x40013000, IRQ 35 (RM0440, tabla 97)."""
    if devices:
        return (
            f"i2c1: I2C.FirmLabI2C @ sysbus 0x40005400 {{ bus: 1; {I2C1_IRQS} }}\n"
            "spi1: SPI.FirmLabSPI @ sysbus 0x40013000 { bus: 1; IRQ -> nvic@35 }\n"
        )
    return f"i2c1: I2C.STM32F7_I2C @ sysbus 0x40005400 {{ {I2C1_IRQS} }}\nbme280: I2C.BME280 @ i2c1 0x76\n"


def script(firmware: str, device_socket: str | None = None) -> str:
    devices = device_socket is not None
    return "\n".join(
        [
            f"path add @{HERE}",
            *([f"include @{HERE}/FirmLabI2C.cs", f"include @{HERE}/FirmLabSPI.cs"] if devices else []),
            'mach create "nucleo-g474re"',
            f"machine LoadPlatformDescription @{HERE}/stm32g474.repl",
            f'machine LoadPlatformDescriptionFromString """\n{timers_description()}{i2c_description(devices)}"""',
            *(
                [f'sysbus.i2c1 ConnectDeviceServer "{device_socket}"', f'sysbus.spi1 ConnectDeviceServer "{device_socket}"']
                if devices
                else []
            ),
            'emulation CreateCANHub "can"',
            "connector Connect sysbus.fdcan1 can",
            "connector Connect sysbus.fdcan2 can",
            f"sysbus LoadELF @{firmware}",
            f'emulation CreateServerSocketTerminal {UART_PORT} "term" false',
            "connector Connect sysbus.usart2 term",
            f'emulation CreateServerSocketTerminal {USART1_PORT} "wire" false',
            "connector Connect sysbus.usart1 wire",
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


# Línea T, T1.3: Renode no tiene un factor de velocidad, pero sí `pause`, `start` y `RunFor`. Fuera de
# 1×, la emulación está en pausa y avanza de a STEP ms de tiempo virtual, uno cada STEP / ritmo.
PACE = {"min": 0.1, "max": 4}
STEP_MS = 10.0
# Con el equipo ocupado, la ida y vuelta de un paso tarda más de lo que separa a dos: el que sale tarde
# avanza también lo que se debía, hasta este tope, y el ritmo pedido se mantiene.
LATE_STEP_MS = 50.0
STEP_DONE = re.compile(r"^\s*firmlab-step\s*$")


def due_ms(late: float, rate: float) -> float:
    """Cuánto avanza un paso que sale `late` segundos tarde. Nunca más de lo que pide el ritmo."""
    return min(LATE_STEP_MS, STEP_MS + max(0.0, late) * 1000 * rate)


def step_command(ms: float = STEP_MS) -> str:
    """Avanza `ms` y avisa: el monitor atiende los comandos en orden, así que el eco sale al final."""
    return f'emulation RunFor "{ms / 1000:.6f}"\necho "firmlab-step"\n'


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
        self.uart_read: dict[str, int] = {}
        self.uart_sent: dict[str, object] | None = None
        # C3.2: USART1, unido con otra placa; `wired` sobrevive a un reinicio.
        self.usart1: socket.socket | None = None
        self.to_uart, self.to_usart1 = Outbox(), Outbox()
        self.wired = False
        self.usart1_sent: dict[str, object] | None = None
        self.usart1_out: list[int] = []
        self.usart1_from = 0.0
        # Línea T, T1.3: el tiempo de la emulación, por tramos de ritmo constante.
        self.rate = 1.0
        self.sim_base = 0.0
        self.stepping = False
        self.next_step = 0.0
        self.stepped_ms = 0.0
        self.steps_from = 0.0
        self.step_ms = STEP_MS
        self.devices: subprocess.Popen[bytes] | None = None
        self.mode = "real"
        self.sensor_values: dict[tuple[str, int], bytes] = {}

    def start_devices(self, socket_path: str) -> bool:
        """El servidor de dispositivos (como en ../qemu-esp32s3/bridge.py); True cuando escucha."""
        if not devices_available():
            return False
        board = os.environ.get("FIRMLAB_BOARD", "nucleo-g474re")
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

    def keep_time(self) -> None:
        """C3.3: una pieza se mueve entre una transacción y la siguiente: I2C1 le dice la hora al servidor."""
        if self.devices is not None and self.monitor is not None:
            self.monitor.sendall(f"sysbus.i2c1 TellTime {TIME_EVERY_MS}\n".encode())

    def start(self) -> None:
        os.makedirs("/tmp/renode", exist_ok=True)
        dev_path = "/tmp/renode/dev.sock"
        if os.path.exists(dev_path):
            os.unlink(dev_path)
        devices = self.start_devices(dev_path)
        path = "/tmp/session.resc"
        with open(path, "w") as f:
            f.write(script(self.firmware, dev_path if devices else None))
        self.proc = subprocess.Popen(
            ["renode", "--disable-gui", "--plain", "-P", str(MONITOR_PORT), "-e", f"include @{path}"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        assert self.proc.stdout is not None
        os.set_blocking(self.proc.stdout.fileno(), False)
        self.uart = connect(UART_PORT)
        self.usart1 = connect(USART1_PORT)
        self.usart1_sent, self.usart1_out = None, []
        self.monitor = connect(MONITOR_PORT)
        self.sent = {}
        self.values, self.asked, self.monitor_buffer = {}, [], b""
        self.uart_read, self.uart_sent = {}, None
        if any(kind == "part" for kind, _ in self.sensor_values):
            self.keep_time()
        self.started = time.monotonic()
        self.sim_base = 0.0
        self.stepping = False
        self.next_watch = time.monotonic() + 1.0
        if self.rate != 1:
            rate, self.rate = self.rate, 1.0
            self.set_pace(rate)

    def set_pace(self, rate: float) -> None:
        """El ritmo que pide la página: 0 pausa, 1 el normal, y otro avanza por pasos."""
        if self.monitor is None or rate == self.rate or not (rate == 0 or PACE["min"] <= rate <= PACE["max"]):
            return
        self.sim_base, self.started = self.at(), time.monotonic()
        before, self.rate = self.rate, rate
        if rate > 0:
            # Antes de seguir: una respuesta retenida con el ritmo viejo detendría a Renode.
            self.to_devices((json.dumps({"type": "pace", "rate": rate}) + "\n").encode())
        if before == 1:
            self.monitor.sendall(b"pause\nemulation SetGlobalAdvanceImmediately true\n")
        elif rate == 1:
            self.monitor.sendall(b"emulation SetGlobalAdvanceImmediately false\nstart\n")
        self.next_step = self.steps_from = time.monotonic()
        self.stepped_ms = 0.0

    def poll_pace(self) -> None:
        """Pide el próximo paso cuando toca y el anterior terminó; una vez por segundo, la velocidad."""
        if self.rate in (0, 1) or self.monitor is None:
            return
        now = time.monotonic()
        if now - self.steps_from >= 1:
            emit({"type": "speed", "ratio": round(self.stepped_ms / 1000 / (now - self.steps_from), 2)})
            self.stepped_ms, self.steps_from = 0.0, now
        if self.stepping or now < self.next_step:
            return
        self.stepping = True
        self.step_ms = due_ms(now - self.next_step, self.rate)
        # Un equipo que no alcanza no acumula pasos atrasados: sigue desde aquí.
        self.next_step = max(self.next_step + self.step_ms / 1000 / self.rate, now - 0.1)
        self.monitor.sendall(step_command(self.step_ms).encode())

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
        for name, command in {**UART_READS, **(USART1_READS if self.wired else {})}.items():
            self.monitor.sendall(f"{command}\n".encode())
            self.asked.append(name)

    def monitor_lines(self, data: bytes) -> list[str]:
        """Las respuestas del monitor a las lecturas pedidas, como líneas `[watch] nombre = valor`
        para el monitor serie cuando el valor cambia."""
        self.monitor_buffer += data
        *lines, self.monitor_buffer = self.monitor_buffer.split(b"\n")
        out = []
        for raw in lines:
            text = re.sub(r"\x1b\[[0-9;]*m", "", raw.decode(errors="replace"))
            if STEP_DONE.match(text):
                self.stepping = False
                self.stepped_ms += self.step_ms
                continue
            match = HEX_LINE.match(text)
            if not match or not self.asked:
                continue
            name = self.asked.pop(0)
            value = int(match.group(1), 16)
            if name in UART_READS or name in USART1_READS:
                self.uart_read[name] = value
                if name == "@cr2":
                    self.report_uart()
                elif name == "@1cr2":
                    self.report_usart1()
                continue
            if self.values.get(name) != value:
                self.values[name] = value
                out.append(f"[watch] {name} = {value} (0x{value:X})\r\n")
        return out

    def report_uart(self) -> None:
        config = uart_config(self.uart_read.get("@baud", 0), self.uart_read.get("@cr1", 0), self.uart_read["@cr2"])
        if config is not None and config != self.uart_sent:
            self.uart_sent = config
            emit({"type": "uart-config", "port": "usart2", **config, "at": self.at()})

    def report_usart1(self) -> None:
        config = uart_config(self.uart_read.get("@1baud", 0), self.uart_read.get("@1cr1", 0), self.uart_read["@1cr2"])
        if self.wired and config is not None and config != self.usart1_sent:
            self.usart1_sent = config
            emit({"type": "uart-config", "port": "usart1", **config, "at": self.at()})

    def on_usart1(self, data: bytes) -> None:
        if not self.wired:
            return
        if not self.usart1_out:
            self.usart1_from = time.monotonic()
            if self.usart1_sent is None:
                self.next_watch = 0.0  # habla y no se sabe a qué velocidad: se pregunta ya
        self.usart1_out += data

    def poll_usart1(self) -> None:
        """Lo que mandó por USART1, cuando la página ya sabe a qué velocidad."""
        if not self.usart1_out or self.usart1_sent is None:
            return
        if len(self.usart1_out) < UART_BATCH and time.monotonic() - self.usart1_from < 0.02:
            return
        for i in range(0, len(self.usart1_out), UART_BATCH):
            emit({"type": "uart-tx", "port": "usart1", "bytes": self.usart1_out[i : i + UART_BATCH], "at": self.at()})
        self.usart1_out = []

    def stop(self) -> None:
        self.to_uart, self.to_usart1 = Outbox(), Outbox()
        for s in (self.uart, self.usart1, self.monitor):
            if s is not None:
                s.close()
        self.uart = self.usart1 = self.monitor = None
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
        return round(self.sim_base + (time.monotonic() - self.started) * 1000 * self.rate, 3)


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    session = Session(sys.argv[1])
    session.start()
    peripherals = dict(PERIPHERALS)
    if session.devices is not None:
        peripherals["i2c"] = peripherals["spi"] = "ok"
    emit({"type": "ready", "engine": "renode-stm32g474", "peripherals": peripherals})
    emit({"type": "capabilities", "pause": True, "rate": PACE, "uartConfig": True})

    sel = selectors.DefaultSelector()

    def register() -> None:
        assert session.uart and session.usart1 and session.monitor and session.proc and session.proc.stdout
        sel.register(session.uart, selectors.EVENT_READ, "uart")
        sel.register(session.usart1, selectors.EVENT_READ, "usart1")
        sel.register(session.monitor, selectors.EVENT_READ, "monitor")
        sel.register(session.proc.stdout, selectors.EVENT_READ, "log")
        if session.devices is not None and session.devices.stdout is not None:
            sel.register(session.devices.stdout, selectors.EVENT_READ, "devices")

    def unregister() -> None:
        for s in (session.uart, session.usart1, session.monitor, session.proc.stdout if session.proc else None):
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
    log_buffer = b""
    devices_buffer = b""
    decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    # La salida serie llega de a pocos bytes: se junta hasta 20 ms (o 2 KB) en un mensaje.
    pending: list[str] = []
    pending_at: float | None = None
    pending_from = 0.0  # reloj de pared: en pausa el de la emulación no avanza
    while True:
        if session.proc is not None and session.proc.poll() is not None:
            emit({"type": "status", "state": "halted", "reason": "renode exited"})
            return 0
        if pending and (sum(map(len, pending)) >= 2048 or time.monotonic() - pending_from >= 0.02):
            emit({"type": "serial", "data": "".join(pending), "at": pending_at})
            pending, pending_at = [], None
        session.poll_watch()
        session.poll_pace()
        session.poll_usart1()
        session.to_uart.pump(session.uart)
        session.to_usart1.pump(session.usart1)
        for key, _ in sel.select(timeout=0.002 if session.rate not in (0, 1) else 0.01 if pending or session.usart1_out or session.to_uart.data or session.to_usart1.data else 0.25):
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
                        session.to_uart.add(str(message.get("data", "")).encode())
                    elif kind == "uart-open" and message.get("port") == "usart1":
                        session.wired, session.usart1_sent, session.usart1_out = message.get("on") is True, None, []
                    elif kind == "uart-rx" and message.get("port") == "usart1" and session.usart1 is not None:
                        session.to_usart1.add(wire_bytes(message))
                    elif kind == "input" and session.monitor is not None:
                        command = button_command(message)
                        if command:
                            session.monitor.sendall(command.encode())
                    elif kind == "timing" and message.get("mode") in ("real", "ideal"):
                        session.mode = str(message["mode"])
                        session.to_devices(line + b"\n")
                    elif kind == "pace" and isinstance(message.get("rate"), (int, float)):
                        session.set_pace(float(message["rate"]))
                    elif kind == "i2c":
                        key = (str(message.get("model")), int(message.get("address", 0)))
                        session.sensor_values[key] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "device":
                        # C3.3: una pieza de un sistema junto a la placa; el servidor dice si la tiene.
                        session.sensor_values[("part", str(message.get("id")))] = line + b"\n"
                        session.to_devices(line + b"\n")
                        session.keep_time()
                    elif kind == "device-input":
                        # Etapa 27B.3: a card on the RC522, the MCP3008's volts; kept for a reset.
                        session.sensor_values[("device", str(message.get("id")))] = line + b"\n"
                        session.to_devices(line + b"\n")
                    elif kind == "reset":
                        unregister()
                        session.stop()
                        session.start()
                        register()
                        log_buffer = b""
                        emit({"type": "status", "state": "running"})
                continue
            if key.data == "devices":
                chunk = os.read(key.fileobj.fileno(), 65536)  # type: ignore[union-attr]
                if not chunk:
                    sel.unregister(key.fileobj)
                    continue
                devices_buffer += chunk
                *dev_lines, devices_buffer = devices_buffer.split(b"\n")
                for raw in dev_lines:
                    try:
                        event = json.loads(raw)
                    except ValueError:
                        continue
                    if event.get("type") in ("i2c-log", "speed", "spi-log", "display", "device"):
                        emit(event)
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
            if key.data == "usart1" and data:
                session.on_usart1(data)
            elif key.data == "uart" and data:
                text = decoder.decode(data)
                if text:
                    pending.append(text)
                    if pending_at is None:
                        pending_at, pending_from = session.at(), time.monotonic()
            elif key.data == "monitor" and data:
                # Del monitor solo interesan las respuestas a las variables vigiladas.
                for text in session.monitor_lines(data):
                    pending.append(text)
                    if pending_at is None:
                        pending_at, pending_from = session.at(), time.monotonic()


if __name__ == "__main__":
    sys.exit(main())
