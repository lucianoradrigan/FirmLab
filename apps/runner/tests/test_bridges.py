import socket
import struct

import pytest


def test_ledc_pin_is_pwm(qemu_bridge):
    model = qemu_bridge.PinModel()
    assert model.changes({"t": "ledc", "ch": 0, "duty": 0, "res": 8, "on": 1, "div": 256 * 62, "clk": 1}) == []
    # El pin aparece cuando el firmware rutea la señal LEDC0 (73) al GPIO 4
    [(pin, state)] = model.changes({"t": "sig", "pin": 4, "sig": 73})
    assert pin == "4" and state["kind"] == "pwm" and state["duty"] == 0
    [(_, state)] = model.changes({"t": "ledc", "ch": 0, "duty": 128, "res": 8, "on": 1, "div": 256 * 62, "clk": 1})
    assert state == {"kind": "pwm", "hz": round(80e6 / 62 / 256, 1), "duty": 0.5}
    # Mismo estado: no se repite
    assert model.changes({"t": "ledc", "ch": 0, "duty": 128, "res": 8, "on": 1, "div": 256 * 62, "clk": 1}) == []
    [(_, state)] = model.changes({"t": "ledc", "ch": 0, "duty": 128, "res": 8, "on": 0, "div": 256 * 62, "clk": 1})
    assert state == {"kind": "digital", "level": 0}


def test_gpio_pins_are_digital(qemu_bridge):
    model = qemu_bridge.PinModel()
    assert model.changes({"t": "gpio", "out": 0, "en": 1 << 5}) == [("5", {"kind": "digital", "level": 0})]
    assert model.changes({"t": "gpio", "out": 1 << 5, "en": 1 << 5}) == [("5", {"kind": "digital", "level": 1})]
    # Un pin que no es salida no se informa
    assert model.changes({"t": "gpio", "out": (1 << 5) | (1 << 6), "en": 1 << 5}) == []


def test_rmt_frame_is_a_grb_colour(qemu_bridge):
    model = qemu_bridge.PinModel()
    model.changes({"t": "sig", "pin": 48, "sig": 81})
    [(pin, state)] = model.changes({"t": "rmt", "ch": 0, "bits": 24, "hex": "10ff00"})
    assert pin == "48" and state == {"kind": "rgb", "r": 255, "g": 16, "b": 0}
    assert model.changes({"t": "rmt", "ch": 0, "bits": 8, "hex": "ff"}) == []


def test_pin_input_line(qemu_bridge):
    assert qemu_bridge.pin_input({"pin": "0", "value": 0}) == b"gpio 0 0\n"
    assert qemu_bridge.pin_input({"pin": "21", "value": 1}) == b"gpio 21 1\n"
    assert qemu_bridge.pin_input({"pin": "99", "value": 1}) is None
    assert qemu_bridge.pin_input({"pin": "PA5", "value": 1}) is None


def test_the_slider_reaches_the_esp32s3_adc_in_millivolts(qemu_bridge):
    """C3.1: GPIO1 to GPIO20 are ADC1 and ADC2; the voltage is clamped to the board's 3.3 V."""
    assert qemu_bridge.pin_input({"pin": "1", "value": 1.65}) == b"gpio 1 1\nadc 1 1650\n"
    assert qemu_bridge.pin_input({"pin": "20", "value": 9}) == b"gpio 20 1\nadc 20 3300\n"
    assert qemu_bridge.pin_input({"pin": "3", "value": -1}) == b"gpio 3 0\nadc 3 0\n"
    assert qemu_bridge.pin_input({"pin": "3", "value": float("nan")}) is None


def test_a_part_of_the_device_server_puts_its_voltage_on_an_adc_pin(qemu_bridge):
    """Línea P, P6: the cell's divider or the charger's STAT, in millivolts; nothing outside the pin's range."""
    assert qemu_bridge.adc_input({"type": "adc", "pin": 1, "mv": 1920}) == b"adc 1 1920\n"
    assert qemu_bridge.adc_input({"type": "adc", "pin": 20, "mv": 0}) == b"adc 20 0\n"
    for pin, mv in ((0, 100), (21, 100), (3, 3301), (3, -1), ("3", 100), (3, 1.5), (None, None)):
        assert qemu_bridge.adc_input({"type": "adc", "pin": pin, "mv": mv}) is None


def test_the_efuses_carry_the_adc_factory_calibration(qemu_bridge):
    """C3.1: decoded as ESP-IDF does, 850 mV reads what the ideal converter gives at each attenuation."""
    words = struct.unpack("<86I", qemu_bridge.efuses())
    part = words[18] | words[19] << 32
    d3 = 900 + (part >> 33 & 0xFF)
    d2 = 800 + (part >> 25 & 0xFF) + d3
    d1 = 700 + (part >> 17 & 0xFF) + d2
    d0 = 800 + (part >> 9 & 0xFF) + d1
    assert [d0, d1, d2, d3] == [round(850 * 4095 / full) for full in (950, 1250, 1750, 3100)]
    assert words[16] & 3 == 1


def test_renode_led_and_pwm_lines(renode_bridge):
    line = "[19:11:57.6454] [NOISY] gpioPortA.ld2: LED state changed to True"
    assert renode_bridge.pin_change(line) == ("PA5", {"kind": "digital", "level": 1})
    line = "[19:11:57.6] [NOISY] timer3: pwm ch1 psc=169 arr=999 ccr=250 on=1"
    assert renode_bridge.pin_change(line) == ("PA6", {"kind": "pwm", "hz": 1000.0, "duty": 0.25})
    line = "[19:11:57.6] [NOISY] timer3: pwm ch1 psc=169 arr=999 ccr=250 on=0"
    assert renode_bridge.pin_change(line) == ("PA6", {"kind": "digital", "level": 0})
    assert renode_bridge.pin_change("[INFO] usart2: hello") is None


def test_renode_i2c1_is_firmlabs_with_the_device_server(renode_bridge):
    """Etapa 27B: con servidor, I2C1 es FirmLabI2C.cs (bus 1) y se conecta al socket; sin él, el F7."""
    script = renode_bridge.script("/fw/firmware.elf", "/tmp/renode/dev.sock")
    assert "FirmLabI2C.cs" in script and "i2c1: I2C.FirmLabI2C @ sysbus 0x40005400 { bus: 1;" in script
    assert script.index("ConnectDeviceServer") < script.index("sysbus LoadELF")
    assert 'sysbus.i2c1 ConnectDeviceServer "/tmp/renode/dev.sock"' in script
    assert "spi1: SPI.FirmLabSPI @ sysbus 0x40013000" in script and "FirmLabSPI.cs" in script
    plain = renode_bridge.script("/fw/firmware.elf")
    assert "FirmLabI2C" not in plain and "spi1" not in plain and "i2c1: I2C.STM32F7_I2C" in plain and "bme280: I2C.BME280 @ i2c1 0x76" in plain


def test_renode_a_late_step_keeps_the_pace(renode_bridge):
    """Con 10 ms fijos y 90 ms de ida y vuelta, a 0,25 el programa iba a 0,11 (C2.2)."""
    due = renode_bridge.due_ms
    assert due(0, 0.25) == due(-0.01, 0.25) == renode_bridge.STEP_MS
    assert due(0.05, 0.25) == 22.5
    assert due(10, 4) == renode_bridge.LATE_STEP_MS
    for rate in (0.1, 0.25, 0.5):
        now = asked = done = 0.0
        while now < 20:
            ms = due(now - asked, rate)
            asked = max(asked + ms / 1000 / rate, now - 0.1)
            done += ms
            now = max(now + 0.09, asked)
        assert 0.9 * rate <= done / 1000 / now <= rate * 1.01, (rate, done / now)


def test_renode_button(renode_bridge):
    assert renode_bridge.button_command({"pin": "PC13", "value": 1}) == "sysbus.gpioPortC.b1 Press\n"
    assert renode_bridge.button_command({"pin": "PC13", "value": 0}) == "sysbus.gpioPortC.b1 Release\n"
    assert renode_bridge.button_command({"pin": "PB3", "value": 1}) is None


def test_renode_pwm_on_every_timer_channel(renode_bridge):
    """Etapa 11.3: TIM2/3/4, channels 1–4, each on its default Nucleo pin."""
    line = "[NOISY] timer4: pwm ch2 psc=169 arr=499 ccr=125 on=1"
    assert renode_bridge.pin_change(line) == ("PB7", {"kind": "pwm", "hz": 2000.0, "duty": 0.25})
    line = "[NOISY] timer2: pwm ch1 psc=0 arr=169999 ccr=0 on=1"
    assert renode_bridge.pin_change(line) == ("PA0", {"kind": "pwm", "hz": 1000.0, "duty": 0.0})


def test_renode_analog_input(renode_bridge):
    """A0 (PA0) is ADC1_IN1: the slider's volts go to the ADC model in mV, clamped to 0–3.3 V."""
    assert renode_bridge.button_command({"pin": "PA0", "value": 1.65}) == "sysbus.adc12 SetVoltage 1650000 1\n"
    assert renode_bridge.button_command({"pin": "PA0", "value": 9}) == "sysbus.adc12 SetVoltage 3300000 1\n"


def test_renode_watch_reads_lab_globals(renode_bridge, tmp_path):
    """The handbook labs leave their result in globals: the bridge reads them from the ELF's symbol
    table and shows each change in the serial monitor."""
    import struct

    # A minimal 32-bit ELF: one SYMTAB with `lab_adc_raw` (4 bytes at 0x20000010) and its STRTAB.
    names = b"\0lab_adc_raw\0"
    symtab = bytes(16) + struct.pack("<IIIBBH", 1, 0x20000010, 4, 0x11, 0, 1)
    header_size, section_size = 52, 40
    strtab_off = header_size
    symtab_off = strtab_off + len(names)
    shoff = symtab_off + len(symtab)
    sections = bytes(section_size)  # the null section
    sections += struct.pack("<IIIIIIIIII", 0, 3, 0, 0, strtab_off, len(names), 0, 0, 1, 0)
    sections += struct.pack("<IIIIIIIIII", 0, 2, 0, 0, symtab_off, len(symtab), 1, 0, 4, 16)
    header = b"\x7fELF" + bytes([1, 1, 1]) + bytes(9) + struct.pack("<HHIIIIIHHHHHH", 2, 40, 1, 0, 0, shoff, 0, header_size, 0, 0, section_size, 3, 0)
    elf = tmp_path / "lab.elf"
    elf.write_bytes(header + names + symtab + sections)
    assert renode_bridge.elf_symbols(str(elf), ("lab_adc_raw", "missing")) == {"lab_adc_raw": (0x20000010, 4)}

    session = renode_bridge.Session(str(elf))
    session.asked = ["lab_adc_raw"]
    assert session.monitor_lines(b"(nucleo-g474re) sysbus ReadDoubleWord 0x20000010\n0x00000800\n") == [
        "[watch] lab_adc_raw = 2048 (0x800)\r\n"
    ]
    session.asked = ["lab_adc_raw"]
    assert session.monitor_lines(b"0x00000800\n") == []  # unchanged: not shown again


def test_renode_reads_the_usart_format(renode_bridge):
    """Línea T, T3.2: palabra, paridad y paradas de CR1/CR2; la palabra cuenta la paridad."""
    config = renode_bridge.uart_config
    assert config(115176, 0x2D, 0) == {"baud": 115176, "dataBits": 8, "parity": "none", "stopBits": 1}
    assert config(9600, 0x2D | 1 << 12 | 1 << 10, 2 << 12) == {"baud": 9600, "dataBits": 8, "parity": "even", "stopBits": 2}
    assert config(9600, 0x2D | 1 << 10 | 1 << 9, 0) == {"baud": 9600, "dataBits": 7, "parity": "odd", "stopBits": 1}
    assert config(115200, 0, 0) is None  # todavía apagado


def test_qemu_reads_uart1s_format(qemu_bridge):
    """C3.2: 9600 and 19200 share CLKDIV; the divider before it (CLK_CONF, patch 0004) tells them apart."""
    config, eight = qemu_bridge.uart_config, 3 << 2 | 1 << 4
    crystal = 0x03700000
    assert config(260 | 7 << 20, eight, crystal | 15 << 12)["baud"] == 9599
    assert config(2083 | 5 << 20, eight, crystal | 1 << 12) == {"baud": 9600, "dataBits": 8, "parity": "none", "stopBits": 1}
    assert config(2083 | 5 << 20, eight, crystal)["baud"] == 19200
    assert config(694 | 7 << 20, 2 << 2 | 3 << 4 | 3, 0x03500000) == {"baud": 115201, "dataBits": 7, "parity": "odd", "stopBits": 2}
    assert config(qemu_bridge.CLKDIV_RESET, eight, crystal) is None  # el programa no lo abrió
    assert config(347, eight, qemu_bridge.NO_CLK_CONF) is None  # imagen anterior al parche


def test_qemu_monitor_answers_by_address(qemu_bridge, tmp_path):
    session = qemu_bridge.Session(str(tmp_path / "fw.bin"))
    assert not session.on_monitor(b"(qemu) xp /1wx 0x60010014\r\n0000000060010014: 0x0000015b\r\n(qemu) \r\n00000000600100")
    assert session.on_monitor(b"78: 0x03701000\r\n")
    assert session.uart_read == {"clkdiv": 0x15B, "clk": 0x03701000}


@pytest.mark.parametrize("engine", ["qemu_bridge", "renode_bridge"])
def test_a_full_socket_makes_the_bytes_wait_in_order(engine, request):
    """C3.12: 2000 short messages to an emulator that does not read used to end the session (BlockingIOError)."""
    bridge = request.getfixturevalue(engine)
    here, there = socket.socketpair()
    here.setblocking(False)
    out, sent, got = bridge.Outbox(), b"", b""
    for i in range(2000):
        piece = f"{i:09d}\n".encode()
        sent += piece
        out.add(piece)
        out.pump(here)
    assert out.data  # it did fill up
    while len(got) < len(sent):
        got += there.recv(65536)
        out.pump(here)
    assert got == sent
    out.add(b"x" * 200_000)
    assert len(out.data) <= bridge.OUTBOX_MAX
    for bad in ([300], ["a"], [True], 10**12, None, "hola"):
        assert bridge.wire_bytes({"bytes": bad}) == b""
    assert bridge.wire_bytes({"bytes": [0, 255]}) == b"\x00\xff"
