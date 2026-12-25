import json

import pytest

from firmlab_runner import emulate, labs


def test_engines_come_from_the_board_packs():
    assert emulate.engine("esp32-s3-devkitc1") == "qemu-esp32s3"
    assert emulate.engine("nucleo-g474re") == "renode-stm32g474"
    with pytest.raises(labs.LabError, match="unknown_board"):
        emulate.engine("../secrets")


@pytest.mark.parametrize("url", ["https://evil.example/fw.bin", "api/build/../../etc/passwd/firmware", "api/build/XYZ/firmware"])
def test_only_runner_firmware(url):
    with pytest.raises(labs.LabError, match="bad_firmware_url"):
        emulate.firmware_for("nucleo-g474re", url)


def test_unknown_build_is_not_found():
    with pytest.raises(labs.LabError, match="not_found"):
        emulate.firmware_for("nucleo-g474re", "/api/build/0123456789abcdef/firmware")


@pytest.mark.parametrize(
    ("asked", "machine", "renode", "qemu"),
    [("", 12, "2", "1"), ("", 1, "1", "1"), ("1", 12, "1", "1"), ("0.5", 12, "0.5", "0.5")],
)
def test_renode_gets_two_cpus_unless_the_server_says_otherwise(tmp_path, monkeypatch, asked, machine, renode, qemu):
    """C3.9: con una CPU, un programa de la NUCLEO que espera corre a 0,58× (docs/fidelidad.md)."""
    monkeypatch.setattr(emulate.settings, "EMULATOR_CPUS", asked)
    monkeypatch.setattr(emulate.settings.os, "cpu_count", lambda: machine)
    for engine, expected in (("renode-stm32g474", renode), ("qemu-esp32s3", qemu)):
        cmd = emulate.emulator_command(engine, tmp_path / "firmware", "eia-emu-x")
        assert cmd[cmd.index("--cpus") + 1] == expected


def test_emulator_command_is_isolated(tmp_path):
    cmd = emulate.emulator_command("renode-stm32g474", tmp_path / "firmware.elf", "eia-emu-x")
    joined = " ".join(cmd)
    for flag in ("--network none", "--read-only", "--cap-drop ALL", "no-new-privileges", "-i"):
        assert flag in joined
    assert cmd[-3:] == ["python3", "/bridge/bridge.py", "/fw/firmware.elf"]


def test_client_messages_lose_the_version():
    assert json.loads(emulate.to_bridge('{"v":1,"type":"serial","data":"hi"}')) == {"type": "serial", "data": "hi"}
    assert emulate.to_bridge('{"v":2,"type":"serial","data":"hi"}') is None
    assert emulate.to_bridge('{"v":1,"type":"load","url":"x"}') is None
    assert emulate.to_bridge("not json") is None
    assert emulate.to_bridge('{"v":1,"type":"serial","data":"' + "x" * 9000 + '"}') is None


def test_bridge_messages_gain_the_version():
    assert emulate.from_bridge(b'{"type":"serial","data":"x","at":1}\n') == {"v": 1, "type": "serial", "data": "x", "at": 1}
    assert emulate.from_bridge(b'{"type":"shell"}') is None
    assert emulate.from_bridge(b"garbage") is None


def test_a_new_type_goes_only_to_a_page_that_announced_it(monkeypatch):
    """Línea T, T0.1: a 0.28 page ends its session on a type it does not know, so it never gets one."""
    monkeypatch.setattr(emulate, "SERVER_TYPES", emulate.SERVER_TYPES | {"uart-config"})
    monkeypatch.setattr(emulate, "FEATURE_OF", {"uart-config": "uart"})
    line = b'{"type":"uart-config","baud":9600}'
    old = emulate.features_of({"v": 1, "type": "load", "board": "nucleo-g474re", "format": "elf", "url": "x"})
    assert emulate.from_bridge(line, old) is None
    assert emulate.from_bridge(b'{"type":"serial","data":"x","at":1}', old)["type"] == "serial"
    assert emulate.from_bridge(line, emulate.features_of({"features": ["caps"]})) is None
    assert emulate.from_bridge(line, emulate.features_of({"features": ["caps", "uart"]}))["baud"] == 9600
    # Whatever else comes in `features` announces nothing.
    for odd in (None, "uart", 7, {"uart": True}, [["uart"], 3]):
        assert emulate.features_of({"features": odd}) == frozenset()


def test_spi_parts_pass_both_ways():
    """Etapa 27.4: a card on the RC522 goes to the bridge; a display's frame and the SPI log come back."""
    assert json.loads(emulate.to_bridge('{"v":1,"type":"device-input","id":"rc522","values":{"card":0}}')) == {
        "type": "device-input", "id": "rc522", "values": {"card": 0}}
    # A whole 320 x 170 frame is about 145 KB of base64: under the line limit of the relay (1 MiB).
    frame = {"type": "display", "id": "st7789", "width": 320, "height": 170, "x": 0, "y": 0, "w": 320, "h": 170,
             "rgb565": "A" * (320 * 170 * 2 * 4 // 3)}
    assert emulate.from_bridge(json.dumps(frame).encode())["type"] == "display"
    assert emulate.from_bridge(b'{"type":"spi-log","entries":[]}') == {"v": 1, "type": "spi-log", "entries": []}
    assert emulate.from_bridge(b'{"type":"device","id":"st7789","state":{"on":true}}')["id"] == "st7789"


def test_pin_throttle_keeps_the_last_state():
    throttle = emulate.PinThrottle(interval=16)
    on = {"type": "pin", "pin": "PA5", "state": {"kind": "digital", "level": 1}}
    off = {"type": "pin", "pin": "PA5", "state": {"kind": "digital", "level": 0}}
    other = {"type": "pin", "pin": "PA6", "state": {"kind": "digital", "level": 1}}
    assert throttle.offer(on, 0) == [on]
    assert throttle.offer(off, 1) == []
    assert throttle.offer(on, 2) == []
    assert throttle.offer(other, 3) == [other]  # cada pin con su propio ritmo
    assert throttle.offer({"type": "serial", "data": "x"}, 4) == [{"type": "serial", "data": "x"}]
    assert throttle.due(10) == []
    assert throttle.due(16) == [on]  # el último estado retenido
    assert throttle.due(40) == []
