"""Pruebas del bloque telemetry-codec: los vectores de oro (los mismos que el C)."""
import math
from pathlib import Path

import pytest
import telemetry_codec as codec

GOLDEN = Path(__file__).parent.parent / "telemetry-proto" / "test" / "golden.txt"


def golden(name: str) -> bytes:
    for line in GOLDEN.read_text(encoding="utf-8").splitlines():
        if line.startswith(name + " "):
            return bytes.fromhex(line.split()[1])
    raise KeyError(name)


TELEMETRY = {
    "node": "nodo-1", "seq": 300, "temperature_c": 21.5, "humidity_pct": 45.25, "pressure_hpa": 1013.25,
    "acc_x_g": 0.0, "acc_y_g": -0.5, "acc_z_g": 1.0, "config_version": 7, "time_sent_us": 1767225600123456,
}
CONFIG = {"version": 7, "protocol": 1, "send_interval_ms": 1000, "sleep_s": 30, "window": 10, "topic": "firmlab/nodo-1/telemetria"}


def test_same_bytes_as_c():
    assert codec.encode(codec.TELEMETRY, TELEMETRY) == golden("telemetry")
    assert codec.encode(codec.CONFIG_ACK, {"node": "nodo-1", "version": 7, "applied": True}) == golden("config_ack")
    assert codec.encode(codec.CONFIG, CONFIG) == golden("config")


def test_round_trip():
    kind, values = codec.decode(golden("telemetry"))
    assert kind == codec.TELEMETRY
    for name, value in TELEMETRY.items():
        assert math.isclose(values[name], value) if isinstance(value, float) else values[name] == value
    assert codec.decode(golden("config")) == (codec.CONFIG, CONFIG)


def test_zeros_are_not_sent():
    assert codec.encode(codec.CONFIG, {}) == bytes([codec.CONFIG])
    assert codec.decode(bytes([codec.CONFIG]))[1]["topic"] == ""


def test_unknown_fields_are_skipped():
    data = golden("config")
    extended = data[:3] + bytes([0x98, 0x06, 0x05]) + data[3:]  # campo 99 = 5
    assert codec.decode(extended) == (codec.CONFIG, CONFIG)


@pytest.mark.parametrize("bad", [b"", bytes([42]), golden("config")[:-3], bytes([codec.CONFIG, 0x08, 0x80])])
def test_rejects_broken_packets(bad):
    with pytest.raises(codec.DecodeError):
        codec.decode(bad)


def test_protobuf_is_smaller_than_json():
    pb = len(codec.encode(codec.TELEMETRY, TELEMETRY))
    assert pb == len(golden("telemetry"))
    assert codec.json_size(TELEMETRY) > 2.5 * pb


def test_sequence_tracker():
    t = codec.SequenceTracker()
    assert [t.feed("a", s) for s in (1, 2, 5, 5, 6)] == [0, 0, 2, 0, 0]
    assert t.lost["a"] == 2 and t.received["a"] == 4 and t.duplicates["a"] == 1
    assert t.feed("a", 1) == 0  # reinicio del nodo: no es pérdida
    assert math.isclose(t.loss_pct("a"), 100 * 2 / 7)
    assert t.loss_pct("b") == 0.0
