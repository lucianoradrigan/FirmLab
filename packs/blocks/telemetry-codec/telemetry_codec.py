"""telemetry_codec: los mensajes de telemetry.proto en Python puro, sin protoc.

Bloque telemetry-codec (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (raspberry/.../codec.py).

Cada paquete va así en el cable: [tipo (1 byte)][protobuf]. Este módulo codifica y decodifica
los tres mensajes del bloque telemetry-proto con las mismas reglas que protoc (proto3: los
ceros no se escriben; los campos desconocidos se saltan). Da los mismos bytes que el códec en C:
lo comprueban los dos contra telemetry-proto/test/golden.txt.

Si en tu Pi tienes protoc, puedes cambiarlo por el código generado:
    protoc --python_out=. telemetry.proto   →   telemetry_pb2.Telemetry.FromString(datos[1:])

Corre igual en el navegador (Pyodide): solo usa struct y json, de la biblioteca estándar.
"""
from __future__ import annotations

import json
import struct

TELEMETRY = 1
CONFIG_ACK = 3
CONFIG = 8

# Por tipo de paquete: (número de campo, nombre, tipo). El número es lo que viaja; el nombre no.
FIELDS: dict[int, list[tuple[int, str, str]]] = {
    TELEMETRY: [
        (1, "node", "string"),
        (2, "seq", "uint32"),
        (3, "temperature_c", "float"),
        (4, "humidity_pct", "float"),
        (5, "pressure_hpa", "float"),
        (6, "acc_x_g", "float"),
        (7, "acc_y_g", "float"),
        (8, "acc_z_g", "float"),
        (9, "config_version", "uint32"),
        (15, "time_sent_us", "fixed64"),
    ],
    CONFIG_ACK: [(1, "node", "string"), (2, "version", "uint32"), (3, "applied", "bool")],
    CONFIG: [
        (1, "version", "uint32"),
        (2, "protocol", "uint32"),
        (3, "send_interval_ms", "uint32"),
        (4, "sleep_s", "uint32"),
        (5, "window", "uint32"),
        (6, "topic", "string"),
    ],
}
NAMES = {TELEMETRY: "telemetry", CONFIG_ACK: "config_ack", CONFIG: "config"}
DEFAULTS = {"string": "", "uint32": 0, "float": 0.0, "fixed64": 0, "bool": False}
# El tipo de cable de cada tipo de campo: 0 varint, 1 ocho bytes, 2 con largo, 5 cuatro bytes.
WIRE = {"uint32": 0, "bool": 0, "fixed64": 1, "string": 2, "float": 5}


class DecodeError(ValueError):
    """Bytes que no son un paquete válido (cortado, tipo desconocido, varint roto)."""


def _varint(value: int) -> bytes:
    out = bytearray()
    while value >= 0x80:
        out.append((value & 0x7F) | 0x80)  # 7 bits y "sigue otro byte"
        value >>= 7
    out.append(value)
    return bytes(out)


def encode(packet_type: int, values: dict) -> bytes:
    """Codifica `values` (un dict con los nombres de FIELDS) como [tipo][protobuf]."""
    out = bytearray([packet_type])
    for number, name, kind in FIELDS[packet_type]:
        value = values.get(name, DEFAULTS[kind])
        if value == DEFAULTS[kind]:
            continue  # proto3 no escribe el valor por defecto
        out += _varint(number << 3 | WIRE[kind])
        if kind == "uint32":
            out += _varint(int(value) & 0xFFFFFFFF)
        elif kind == "bool":
            out += b"\x01"
        elif kind == "float":
            out += struct.pack("<f", value)  # IEEE 754, little-endian
        elif kind == "fixed64":
            out += struct.pack("<Q", value)
        else:
            raw = str(value).encode("utf-8")
            out += _varint(len(raw)) + raw
    return bytes(out)


def _read_varint(data: bytes, pos: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        if pos >= len(data) or shift > 63:
            raise DecodeError("varint cortado")
        byte = data[pos]
        pos += 1
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value, pos
        shift += 7


def decode(data: bytes) -> tuple[int, dict]:
    """Decodifica un paquete. Devuelve (tipo, dict con TODOS los campos, los ausentes en cero)."""
    if not data:
        raise DecodeError("paquete vacío")
    packet_type = data[0]
    if packet_type not in FIELDS:
        raise DecodeError(f"tipo de paquete desconocido: {packet_type}")
    by_number = {number: (name, kind) for number, name, kind in FIELDS[packet_type]}
    values = {name: DEFAULTS[kind] for _, name, kind in FIELDS[packet_type]}
    pos = 1
    while pos < len(data):
        key, pos = _read_varint(data, pos)
        number, wire = key >> 3, key & 7
        if wire == 0:
            raw, pos = _read_varint(data, pos)
        elif wire == 1:
            raw, pos = data[pos : pos + 8], pos + 8
        elif wire == 2:
            length, pos = _read_varint(data, pos)
            raw, pos = data[pos : pos + length], pos + length
        elif wire == 5:
            raw, pos = data[pos : pos + 4], pos + 4
        else:
            raise DecodeError(f"tipo de cable {wire} no soportado")
        if pos > len(data):
            raise DecodeError("paquete cortado")
        field = by_number.get(number)
        if field is None or WIRE[field[1]] != wire:
            continue  # campo desconocido (de una versión más nueva): se salta
        name, kind = field
        if kind == "uint32":
            values[name] = raw & 0xFFFFFFFF
        elif kind == "bool":
            values[name] = raw != 0
        elif kind == "float":
            values[name] = struct.unpack("<f", raw)[0]
        elif kind == "fixed64":
            values[name] = struct.unpack("<Q", raw)[0]
        else:
            values[name] = raw.decode("utf-8", errors="replace")
    return packet_type, values


def json_size(values: dict) -> int:
    """Lo que mediría el mismo mensaje en el JSON más compacto (sin espacios): para comparar."""
    return len(json.dumps(values, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))


class SequenceTracker:
    """Cuenta los mensajes perdidos de cada nodo mirando los saltos del número de secuencia.

    Un salto de 41 a 44 son 2 perdidos. Un número menor que el último es un reinicio del nodo
    (o un duplicado de QoS 1, si es el mismo): no se cuenta como pérdida.
    """

    def __init__(self) -> None:
        self.last: dict[str, int] = {}
        self.received: dict[str, int] = {}
        self.lost: dict[str, int] = {}
        self.duplicates: dict[str, int] = {}

    def feed(self, node: str, seq: int) -> int:
        """Registra un mensaje; devuelve cuántos faltaron justo antes de él."""
        gap = 0
        last = self.last.get(node)
        if last is not None and seq == last:
            self.duplicates[node] = self.duplicates.get(node, 0) + 1
            return 0
        if last is not None and seq > last + 1:
            gap = seq - last - 1
        self.last[node] = seq
        self.received[node] = self.received.get(node, 0) + 1
        self.lost[node] = self.lost.get(node, 0) + gap
        return gap

    def loss_pct(self, node: str) -> float:
        total = self.received.get(node, 0) + self.lost.get(node, 0)
        return 100.0 * self.lost.get(node, 0) / total if total else 0.0
