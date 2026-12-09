"""ble_config_client: la Pi le manda la configuración a un nodo por BLE y espera su acuse.

Bloque ble-config-client (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (raspberry/.../ble).

Usa bleak 0.22 (pip install bleak==0.22.3), que habla con BlueZ en la Pi. El otro lado es el
bloque firmlab-ble-config de la ESP32: los UUID son los mismos (una prueba lo comprueba
leyendo el header en C).

EL ORDEN IMPORTA
    1. Activar las notificaciones de ACK ANTES de escribir la configuración: si el nodo
       contesta muy rápido y aún no estamos escuchando, el acuse se pierde.
    2. Escribir con respuesta (response=True): la escritura se confirma a nivel GATT.
    3. Esperar el ConfigAck con la MISMA versión: uno de una versión vieja no vale.
"""
from __future__ import annotations

import asyncio

import telemetry_codec as codec

SERVICE_UUID = "6f3e0001-8c2b-4b7e-9a51-3d2f6c1b7a90"
CONFIG_UUID = "6f3e0002-8c2b-4b7e-9a51-3d2f6c1b7a90"
ACK_UUID = "6f3e0003-8c2b-4b7e-9a51-3d2f6c1b7a90"


class ConfigNotApplied(RuntimeError):
    pass


async def send_config(client, config: dict, timeout: float = 5.0) -> dict:
    """Manda `config` a un cliente bleak ya conectado y devuelve el ConfigAck del nodo."""
    loop = asyncio.get_running_loop()
    acked: asyncio.Future = loop.create_future()

    def on_ack(_sender, data: bytearray) -> None:
        try:
            kind, values = codec.decode(bytes(data))
        except codec.DecodeError:
            return
        if kind == codec.CONFIG_ACK and values["version"] == config["version"] and not acked.done():
            acked.set_result(values)

    await client.start_notify(ACK_UUID, on_ack)
    try:
        await client.write_gatt_char(CONFIG_UUID, codec.encode(codec.CONFIG, config), response=True)
        ack = await asyncio.wait_for(acked, timeout)
    finally:
        await client.stop_notify(ACK_UUID)
    if not ack["applied"]:
        raise ConfigNotApplied(f"el nodo {ack['node']} no pudo aplicar la versión {ack['version']}")
    return ack


async def configure(name: str, config: dict, scan_timeout: float = 10.0) -> dict:  # pragma: no cover - radio real
    """Busca el nodo por su nombre BLE, conecta y le manda la configuración."""
    from bleak import BleakClient, BleakScanner

    device = await BleakScanner.find_device_by_name(name, timeout=scan_timeout)
    if device is None:
        raise LookupError(f"no se encontró {name}")
    async with BleakClient(device) as client:
        return await send_config(client, config)
