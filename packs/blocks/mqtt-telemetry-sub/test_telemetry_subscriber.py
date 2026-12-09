"""Pruebas del bloque mqtt-telemetry-sub con un cliente paho falso (sin red ni broker)."""
from types import SimpleNamespace

import telemetry_codec as codec
from telemetry_store import TelemetryStore
from telemetry_subscriber import ACK_FILTER, TELEMETRY_FILTER, TelemetrySubscriber


class FakeClient:
    """Lo mínimo de paho.mqtt.client.Client que usa el bloque."""

    def __init__(self):
        self.on_connect = self.on_message = None
        self.subscriptions = []
        self.published = []

    def subscribe(self, topic, qos=0):
        self.subscriptions.append((topic, qos))

    def publish(self, topic, payload, qos=0, retain=False):
        self.published.append((topic, payload, qos, retain))

    def deliver(self, topic, payload):
        self.on_message(self, None, SimpleNamespace(topic=topic, payload=payload))


def tele(seq, node="nodo-1"):
    return codec.encode(codec.TELEMETRY, {"node": node, "seq": seq, "temperature_c": 20.5})


def test_subscribes_on_every_connect():
    client = FakeClient()
    TelemetrySubscriber(client)
    client.on_connect(client, None, {}, 0, None)
    client.on_connect(client, None, {}, 0, None)  # reconexión
    assert client.subscriptions == [(TELEMETRY_FILTER, 1), (ACK_FILTER, 1)] * 2


def test_decodes_counts_losses_and_stores():
    client = FakeClient()
    got = []
    store = TelemetryStore(":memory:")
    sub = TelemetrySubscriber(client, on_telemetry=lambda node, v: got.append((node, v["seq"], v["gap"])), store=store)
    for seq in (1, 2, 5):
        client.deliver("firmlab/nodo-1/telemetria", tele(seq))
    client.deliver("firmlab/nodo-1/telemetria", b"\x01\x08")  # cortado
    client.deliver("firmlab/nodo-1/config_ack", codec.encode(codec.CONFIG_ACK, {"node": "nodo-1", "version": 2, "applied": True}))
    assert got == [("nodo-1", 1, 0), ("nodo-1", 2, 0), ("nodo-1", 5, 2)]
    assert sub.tracker.lost["nodo-1"] == 2 and sub.bad_packets == 1
    assert sub.acks["nodo-1"]["version"] == 2 and store.last_ack("nodo-1")["applied"] == 1
    assert store.latest("nodo-1")["seq"] == 5


def test_node_from_topic_and_config_retained():
    client = FakeClient()
    sub = TelemetrySubscriber(client)
    values = sub.handle("firmlab/nodo-9/telemetria", codec.encode(codec.TELEMETRY, {"seq": 1}))
    assert values["node"] == "nodo-9"
    sub.send_config("nodo-9", {"version": 4, "send_interval_ms": 500})
    topic, payload, qos, retain = client.published[0]
    assert topic == "firmlab/nodo-9/config" and qos == 1 and retain
    assert codec.decode(payload)[1]["version"] == 4
