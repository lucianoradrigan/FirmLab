"""Pruebas del bloque udp-tcp-receiver: el decodificador sin red y los servidores en loopback."""
import asyncio
import socket

import pytest
import telemetry_codec as codec
from telemetry_receiver import FrameDecoder, FrameError, Receiver, frame, serve_tcp, serve_udp


def tele(seq):
    return codec.encode(codec.TELEMETRY, {"node": "nodo-1", "seq": seq})


def test_frames_split_anywhere():
    stream = b"".join(frame(tele(s)) for s in (1, 2, 3))
    for cut in range(1, len(stream)):
        decoder = FrameDecoder()
        frames = decoder.feed(stream[:cut]) + decoder.feed(stream[cut:])
        assert frames == [tele(1), tele(2), tele(3)]


def test_frame_header_is_big_endian():
    assert frame(b"x" * 300)[:2] == bytes([0x01, 0x2C])


@pytest.mark.parametrize("bad", [b"\x00\x00", b"\xff\xff"])
def test_bad_length_is_an_error(bad):
    with pytest.raises(FrameError):
        FrameDecoder().feed(bad)


def test_udp_and_tcp_on_loopback():
    async def run():
        got = []
        receiver = Receiver(lambda ch, v, peer: got.append((ch, v["seq"], v["gap"])))
        udp = await serve_udp(receiver, "127.0.0.1", 0)
        udp_port = udp.get_extra_info("sockname")[1]
        tcp = await serve_tcp(receiver, "127.0.0.1", 0)
        tcp_port = tcp.sockets[0].getsockname()[1]
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        for seq in (1, 3):
            sock.sendto(tele(seq), ("127.0.0.1", udp_port))
        sock.sendto(b"\x09basura", ("127.0.0.1", udp_port))
        sock.close()
        reader, writer = await asyncio.open_connection("127.0.0.1", tcp_port)
        writer.write(frame(tele(4)) + frame(tele(5))[:3])
        await writer.drain()
        await asyncio.sleep(0.05)
        writer.write(frame(tele(5))[3:])
        await writer.drain()
        for _ in range(100):
            if len(got) == 4:
                break
            await asyncio.sleep(0.01)
        writer.close()
        udp.close()
        tcp.close()
        await tcp.wait_closed()
        return got, receiver

    got, receiver = asyncio.run(run())
    assert got == [("udp", 1, 0), ("udp", 3, 1), ("tcp", 4, 0), ("tcp", 5, 0)]
    assert receiver.bad_packets == 1 and receiver.tracker.lost["nodo-1"] == 1
