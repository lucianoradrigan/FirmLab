"""telemetry_subscriber: la Pi escucha la telemetría de los nodos por MQTT.

Bloque mqtt-telemetry-sub (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (raspberry/.../mqtt_client.py).

Usa paho-mqtt 2.x (pip install paho-mqtt==2.1.0). En el navegador, FirmLab le pasa un cliente
falso con la misma forma, conectado al broker simulado: por eso la clase recibe el cliente ya
hecho en vez de crearlo ella.

LO QUE HACE
    1. Al conectar (y al RECONECTAR) se suscribe a firmlab/+/telemetria: si la suscripción va
       fuera de on_connect, una caída del broker la borra y nadie se entera.
    2. Cada mensaje se decodifica (telemetry_codec), se revisa el número de secuencia para
       contar pérdidas y se entrega a on_telemetry (y al almacén, si hay uno).
    3. Un paquete roto se cuenta y se descarta: nunca tumba al suscriptor.
"""
from __future__ import annotations

from typing import Any, Callable

import telemetry_codec as codec

TELEMETRY_FILTER = "firmlab/+/telemetria"
ACK_FILTER = "firmlab/+/config_ack"


def config_topic(node: str) -> str:
    """Donde la Pi publica (retenida) la configuración de un nodo."""
    return f"firmlab/{node}/config"


class TelemetrySubscriber:
    def __init__(self, client: Any, on_telemetry: Callable[[str, dict], None] | None = None, store: Any = None, qos: int = 1):
        self.client = client
        self.on_telemetry = on_telemetry
        self.store = store
        self.qos = qos
        self.tracker = codec.SequenceTracker()
        self.bad_packets = 0
        self.acks: dict[str, dict] = {}
        client.on_connect = self._on_connect
        client.on_message = self._on_message

    # Firmas de paho-mqtt 2.x (CallbackAPIVersion.VERSION2).
    def _on_connect(self, client, userdata, flags, reason_code, properties=None):
        client.subscribe(TELEMETRY_FILTER, qos=self.qos)
        client.subscribe(ACK_FILTER, qos=self.qos)

    def _on_message(self, client, userdata, message):
        self.handle(message.topic, bytes(message.payload))

    def handle(self, topic: str, payload: bytes) -> dict | None:
        try:
            kind, values = codec.decode(payload)
        except codec.DecodeError:
            self.bad_packets += 1
            return None
        if kind == codec.CONFIG_ACK:
            self.acks[values["node"]] = values
            if self.store is not None:
                self.store.add_ack(values)
            return values
        if kind != codec.TELEMETRY:
            return None
        # El nodo dice quién es en el mensaje; si no, se toma del tópico firmlab/<nodo>/...
        node = values["node"] or (topic.split("/")[1] if topic.count("/") >= 2 else "?")
        values["node"] = node
        values["gap"] = self.tracker.feed(node, values["seq"])
        if self.store is not None:
            self.store.add({k: v for k, v in values.items() if k != "gap"}, channel="mqtt")
        if self.on_telemetry is not None:
            self.on_telemetry(node, values)
        return values

    def send_config(self, node: str, config: dict) -> None:
        """Publica la configuración retenida: el nodo la recibe aunque se conecte después."""
        self.client.publish(config_topic(node), codec.encode(codec.CONFIG, config), qos=1, retain=True)


def connect(host: str = "localhost", port: int = 1883, client_id: str = "firmlab-pi", **kwargs) -> TelemetrySubscriber:
    """Crea el cliente paho real, conecta y arranca su hilo de red. Solo fuera del navegador."""
    import paho.mqtt.client as mqtt

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=client_id)
    subscriber = TelemetrySubscriber(client, **kwargs)
    client.connect(host, port, keepalive=30)
    client.loop_start()
    return subscriber
