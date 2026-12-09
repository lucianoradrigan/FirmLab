"""Pruebas del bloque mosquitto-broker: la configuración tiene lo que los labs suponen."""
from pathlib import Path

CONF = Path(__file__).with_name("mosquitto.conf")


def settings():
    out = {}
    for line in CONF.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            key, _, value = line.partition(" ")
            out.setdefault(key, []).append(value)
    return out


def test_listens_on_all_interfaces_and_persists():
    s = settings()
    assert s["listener"] == ["1883 0.0.0.0"]
    assert s["persistence"] == ["true"] and s["max_queued_messages"] == ["1000"]


def test_every_line_is_commented_nearby():
    # Bloque para enseñar: cada grupo de opciones lleva su comentario encima.
    lines = CONF.read_text(encoding="utf-8").splitlines()
    for i, line in enumerate(lines):
        if line and not line.startswith("#") and (i == 0 or not lines[i - 1]):
            raise AssertionError(f"línea {i + 1} sin comentario: {line}")


def test_compose_pins_the_image():
    compose = CONF.with_name("compose.yaml").read_text(encoding="utf-8")
    assert "eclipse-mosquitto:2.0.20" in compose and "./mosquitto.conf:/mosquitto/config/mosquitto.conf:ro" in compose
