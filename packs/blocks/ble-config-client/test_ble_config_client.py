"""Pruebas del bloque ble-config-client con un cliente bleak falso que hace de nodo."""
import asyncio
import re
from pathlib import Path

import pytest
import telemetry_codec as codec
from ble_config_client import ACK_UUID, CONFIG_UUID, SERVICE_UUID, ConfigNotApplied, send_config


class FakeNode:
    """Lo que hace firmlab_ble_config + su ejemplo: decodifica, guarda y notifica el ACK."""

    def __init__(self, applied=True, stale_first=False):
        self.applied = applied
        self.stale_first = stale_first
        self.notify = {}
        self.writes = []

    async def start_notify(self, uuid, callback):
        self.notify[uuid] = callback

    async def stop_notify(self, uuid):
        del self.notify[uuid]

    async def write_gatt_char(self, uuid, data, response=False):
        assert uuid == CONFIG_UUID and response
        assert ACK_UUID in self.notify, "las notificaciones tienen que estar activas antes de escribir"
        self.writes.append(bytes(data))
        _, config = codec.decode(bytes(data))
        if self.stale_first:
            self.notify[ACK_UUID](None, bytearray(codec.encode(codec.CONFIG_ACK, {"node": "n", "version": config["version"] - 1, "applied": True})))
        ack = codec.encode(codec.CONFIG_ACK, {"node": "nodo-1", "version": config["version"], "applied": self.applied})
        asyncio.get_running_loop().call_later(0.01, self.notify[ACK_UUID], None, bytearray(ack))


def test_sends_and_waits_for_matching_ack():
    node = FakeNode(stale_first=True)
    ack = asyncio.run(send_config(node, {"version": 5, "send_interval_ms": 2000}))
    assert ack == {"node": "nodo-1", "version": 5, "applied": True}
    assert node.notify == {}  # se dejó de escuchar
    assert codec.decode(node.writes[0])[1]["send_interval_ms"] == 2000


def test_not_applied_raises():
    with pytest.raises(ConfigNotApplied):
        asyncio.run(send_config(FakeNode(applied=False), {"version": 1}))


def test_timeout():
    class Silent(FakeNode):
        async def write_gatt_char(self, uuid, data, response=False):
            pass

    with pytest.raises(asyncio.TimeoutError):
        asyncio.run(send_config(Silent(), {"version": 1}, timeout=0.05))


def test_uuids_match_the_esp32_block():
    header = (Path(__file__).parent.parent / "firmlab-ble-config" / "include" / "firmlab_ble_config.h").read_text(encoding="utf-8")
    found = dict(re.findall(r'#define FIRMLAB_BLE_(\w+)_UUID\s+"([0-9a-f-]+)"', header))
    assert found == {"SERVICE": SERVICE_UUID, "CONFIG": CONFIG_UUID, "ACK": ACK_UUID}


def test_uuid_bytes_in_the_c_source_are_the_same_uuids_reversed():
    source = (Path(__file__).parent.parent / "firmlab-ble-config" / "firmlab_ble_config.c").read_text(encoding="utf-8")
    arrays = re.findall(r"BLE_UUID128_INIT\(([^)]*)\)", source)
    as_text = []
    for array in arrays:
        raw = bytes(int(b, 16) for b in array.replace("\n", " ").split(","))[::-1].hex()
        as_text.append(f"{raw[:8]}-{raw[8:12]}-{raw[12:16]}-{raw[16:20]}-{raw[20:]}")
    assert as_text == [SERVICE_UUID, CONFIG_UUID, ACK_UUID]
