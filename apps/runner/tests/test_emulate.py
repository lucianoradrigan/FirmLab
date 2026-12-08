import json

import pytest

from embedded_ia_runner import emulate, labs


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
