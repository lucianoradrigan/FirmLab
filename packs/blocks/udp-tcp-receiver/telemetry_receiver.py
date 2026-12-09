"""telemetry_receiver: la Pi recibe telemetría por UDP y por TCP (con marco de largo).

Bloque udp-tcp-receiver (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (raspberry/.../transport.py).

UDP: cada datagrama es un paquete entero. TCP: un chorro de bytes; cada paquete viene detrás
de su largo en 2 bytes big-endian (el mismo marco que el bloque firmlab-tcp de la ESP32).

FrameDecoder separa los paquetes de un chorro TCP sin tocar la red ("sans-IO"): recibe trozos
de cualquier tamaño y devuelve los paquetes completos. Por eso se prueba sin sockets y corre
igual en el navegador. Los servidores usan asyncio: un hilo atiende a todos los nodos.
"""
from __future__ import annotations

import asyncio
from typing import Callable

import telemetry_codec as codec

MAX_FRAME = 1024  # un nodo de telemetría nunca manda más; un largo mayor es basura


class FrameError(ValueError):
    pass


class FrameDecoder:
    """Junta bytes de TCP y devuelve los paquetes [largo alto][largo bajo][paquete…] completos."""

    def __init__(self, max_frame: int = MAX_FRAME) -> None:
        self.buffer = bytearray()
        self.max_frame = max_frame

    def feed(self, chunk: bytes) -> list[bytes]:
        self.buffer += chunk
        frames = []
        while len(self.buffer) >= 2:
            length = int.from_bytes(self.buffer[:2], "big")
            if length == 0 or length > self.max_frame:
                # Se perdió la sincronía (o no es un nodo nuestro): no hay forma segura de
                # reencontrar el próximo marco, así que se corta la conexión.
                raise FrameError(f"largo de marco inválido: {length}")
            if len(self.buffer) < 2 + length:
                break  # falta el resto: llegará en el próximo trozo
            frames.append(bytes(self.buffer[2 : 2 + length]))
            del self.buffer[: 2 + length]
        return frames


def frame(packet: bytes) -> bytes:
    """El marco que manda firmlab_tcp_send_frame(): para probar y para el simulador."""
    return len(packet).to_bytes(2, "big") + packet


Handler = Callable[[str, dict, str], None]  # (canal, valores, dirección del nodo)


class Receiver:
    """Decodifica, cuenta pérdidas y entrega. Los dos servidores comparten uno."""

    def __init__(self, on_telemetry: Handler | None = None, store=None) -> None:
        self.on_telemetry = on_telemetry
        self.store = store
        self.tracker = codec.SequenceTracker()
        self.bad_packets = 0

    def packet(self, channel: str, data: bytes, peer: str) -> dict | None:
        try:
            kind, values = codec.decode(data)
        except codec.DecodeError:
            self.bad_packets += 1
            return None
        if kind != codec.TELEMETRY:
            return None
        values["gap"] = self.tracker.feed(values["node"], values["seq"])
        if self.store is not None:
            self.store.add({k: v for k, v in values.items() if k != "gap"}, channel=channel)
        if self.on_telemetry is not None:
            self.on_telemetry(channel, values, peer)
        return values


class _UdpProtocol(asyncio.DatagramProtocol):
    def __init__(self, receiver: Receiver) -> None:
        self.receiver = receiver

    def datagram_received(self, data: bytes, addr) -> None:
        self.receiver.packet("udp", data, f"{addr[0]}:{addr[1]}")


async def serve_udp(receiver: Receiver, host: str = "0.0.0.0", port: int = 5005):
    loop = asyncio.get_running_loop()
    transport, _ = await loop.create_datagram_endpoint(lambda: _UdpProtocol(receiver), local_addr=(host, port))
    return transport


async def serve_tcp(receiver: Receiver, host: str = "0.0.0.0", port: int = 5006):
    async def client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        peer = "%s:%s" % writer.get_extra_info("peername")[:2]
        decoder = FrameDecoder()
        try:
            while chunk := await reader.read(4096):
                for packet in decoder.feed(chunk):
                    receiver.packet("tcp", packet, peer)
        except (FrameError, ConnectionError):
            receiver.bad_packets += 1
        finally:
            writer.close()

    return await asyncio.start_server(client, host, port)


async def main() -> None:  # pragma: no cover - para correrlo en la Pi
    receiver = Receiver(lambda ch, v, peer: print(ch, peer, v["node"], v["seq"], "perdidos:", v["gap"]))
    await serve_udp(receiver)
    server = await serve_tcp(receiver)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":  # pragma: no cover
    asyncio.run(main())
