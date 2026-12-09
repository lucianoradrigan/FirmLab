"""Pruebas del bloque telemetry-store."""
import pytest
from telemetry_store import TelemetryStore


def msg(seq, node="nodo-1", t=21.0):
    return {"node": node, "seq": seq, "temperature_c": t, "time_sent_us": 0}


def test_add_and_latest(tmp_path):
    store = TelemetryStore(tmp_path / "t.db")
    for seq in (1, 2, 3):
        store.add(msg(seq, t=20.0 + seq), channel="mqtt", received_at=100.0 + seq)
    latest = store.latest("nodo-1")
    assert latest["seq"] == 3 and latest["temperature_c"] == 23.0 and latest["channel"] == "mqtt"
    assert latest["time_sent_us"] is None
    assert store.series("nodo-1", "temperature_c", since=102.0) == [(102.0, 22.0), (103.0, 23.0)]
    assert store.latest("otro") is None
    store.close()
    # El archivo queda: otra conexión lo lee.
    assert TelemetryStore(tmp_path / "t.db").latest("nodo-1")["seq"] == 3


def test_losses_per_node():
    store = TelemetryStore(":memory:")
    for seq in (1, 2, 4, 7):
        store.add(msg(seq))
    store.add(msg(10, node="nodo-2"))
    assert store.losses() == {
        "nodo-1": {"received": 4, "expected": 7, "lost": 3},
        "nodo-2": {"received": 1, "expected": 1, "lost": 0},
    }


def test_acks_and_injection():
    store = TelemetryStore(":memory:")
    store.add_ack({"node": "nodo-1", "version": 3, "applied": True}, received_at=5.0)
    assert store.last_ack("nodo-1")["version"] == 3
    # Un nombre de nodo malicioso es solo texto: los parámetros ? lo protegen.
    store.add(msg(1, node="x'); DROP TABLE telemetry; --"))
    assert store.latest("x'); DROP TABLE telemetry; --")["seq"] == 1
    with pytest.raises(ValueError):
        store.series("nodo-1", "seq; DROP TABLE telemetry")
