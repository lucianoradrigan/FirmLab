"""Pruebas del bloque bme688-smbus con un BME688 falso por registros (sin /dev/i2c).

Las cuentas enteras del driver se comparan con las fórmulas en coma flotante de la hoja de
datos (§3.3, "floating point"): dos caminos distintos que tienen que llegar al mismo número.
"""
import math
import struct

import pytest
from bme688_smbus import BME688, CHIP_ID

# Una calibración típica (valores del orden de los de un chip real).
CAL = dict(t1=26000, t2=26300, t3=3, p1=36500, p2=-10400, p3=88, p4=7200, p5=-60, p6=30, p7=35, p8=-4000,
           p9=-2900, p10=30, h1=760, h2=1020, h3=0, h4=45, h5=20, h6=120, h7=-100, g1=-40, g2=-9000, g3=18)


class FakeBme688:
    """Un SMBus de smbus2 con un BME688 en 0x77: registros, reinicio y modo forzado."""

    def __init__(self, temp_adc=500000, press_adc=400000, hum_adc=22000, gas_adc=600, gas_range=5):
        self.regs = bytearray(256)
        self.regs[0xD0] = CHIP_ID
        c = CAL
        c1 = bytearray(23)
        c1[0:2] = struct.pack("<h", c["t2"]); c1[2] = c["t3"] & 0xFF
        c1[4:6] = struct.pack("<H", c["p1"]); c1[6:8] = struct.pack("<h", c["p2"]); c1[8] = c["p3"] & 0xFF
        c1[10:12] = struct.pack("<h", c["p4"]); c1[12:14] = struct.pack("<h", c["p5"])
        c1[14] = c["p7"] & 0xFF; c1[15] = c["p6"] & 0xFF
        c1[18:20] = struct.pack("<h", c["p8"]); c1[20:22] = struct.pack("<h", c["p9"]); c1[22] = c["p10"]
        c2 = bytearray(14)
        c2[0] = c["h2"] >> 4; c2[1] = (c["h2"] & 0x0F) << 4 | (c["h1"] & 0x0F); c2[2] = c["h1"] >> 4
        c2[3:8] = bytes(v & 0xFF for v in (c["h3"], c["h4"], c["h5"], c["h6"], c["h7"]))
        c2[8:10] = struct.pack("<H", c["t1"]); c2[10:12] = struct.pack("<h", c["g2"])
        c2[12] = c["g1"] & 0xFF; c2[13] = c["g3"] & 0xFF
        self.regs[0x8A:0x8A + 23] = c1
        self.regs[0xE1:0xE1 + 14] = c2
        self.regs[0x00] = 40; self.regs[0x02] = 0x10
        self.raw = (temp_adc, press_adc, hum_adc, gas_adc, gas_range)
        self.writes = []

    def read_byte_data(self, addr, reg):
        assert addr == 0x77
        return self.regs[reg]

    def read_i2c_block_data(self, addr, reg, n):
        assert addr == 0x77
        return list(self.regs[reg:reg + n])

    def write_byte_data(self, addr, reg, value):
        self.writes.append((reg, value))
        if reg == 0x74 and value & 0x03 == 0x01:  # modo forzado: la medición queda lista
            t, p, h, g, r = self.raw
            d = self.regs
            d[0x1F], d[0x20], d[0x21] = p >> 12, (p >> 4) & 0xFF, (p & 0x0F) << 4
            d[0x22], d[0x23], d[0x24] = t >> 12, (t >> 4) & 0xFF, (t & 0x0F) << 4
            d[0x25], d[0x26] = h >> 8, h & 0xFF
            d[0x2C], d[0x2D] = g >> 2, (g & 0x03) << 6 | 0x30 | r
            d[0x1D] = 0x80


def reference(temp_adc, press_adc, hum_adc):
    """Las fórmulas en coma flotante de la hoja de datos."""
    c = CAL
    var1 = (temp_adc / 16384.0 - c["t1"] / 1024.0) * c["t2"]
    var2 = ((temp_adc / 131072.0 - c["t1"] / 8192.0) ** 2) * (c["t3"] * 16.0)
    t_fine = var1 + var2
    t = t_fine / 5120.0
    var1 = t_fine / 2.0 - 64000.0
    var2 = var1 * var1 * (c["p6"] / 131072.0) + var1 * c["p5"] * 2.0
    var2 = var2 / 4.0 + c["p4"] * 65536.0
    var1 = ((c["p3"] * var1 * var1) / 16384.0 + c["p2"] * var1) / 524288.0
    var1 = (1.0 + var1 / 32768.0) * c["p1"]
    p = 1048576.0 - press_adc
    p = ((p - var2 / 4096.0) * 6250.0) / var1
    var1 = c["p9"] * p * p / 2147483648.0
    var2 = p * (c["p8"] / 32768.0)
    var3 = (p / 256.0) ** 3 * (c["p10"] / 131072.0)
    p = p + (var1 + var2 + var3 + c["p7"] * 128.0) / 16.0
    var1 = hum_adc - (c["h1"] * 16.0 + (c["h3"] / 2.0) * t)
    var2 = var1 * (c["h2"] / 262144.0 * (1.0 + c["h4"] / 16384.0 * t + c["h5"] / 1048576.0 * t * t))
    h = var2 + (c["h6"] / 16384.0 + c["h7"] / 2097152.0 * t) * var2 * var2
    return t, p / 100.0, h


@pytest.mark.parametrize("temp_adc,press_adc,hum_adc", [(500000, 400000, 22000), (470000, 380000, 26000), (540000, 420000, 19000)])
def test_integer_maths_matches_the_float_formulas(temp_adc, press_adc, hum_adc):
    sensor = BME688(FakeBme688(temp_adc, press_adc, hum_adc), sleep=lambda s: None)
    got = sensor.read()
    t, p, h = reference(temp_adc, press_adc, hum_adc)
    assert abs(got["temperature_c"] - t) < 0.02
    assert abs(got["pressure_hpa"] - p) < 0.1
    assert abs(got["humidity_pct"] - h) < 0.1
    assert 0 < got["temperature_c"] < 60 and 800 < got["pressure_hpa"] < 1200 and 0 < got["humidity_pct"] < 100


def test_gas_and_setup_registers():
    bus = FakeBme688(gas_adc=600, gas_range=5)
    sensor = BME688(bus, sleep=lambda s: None)
    reading = sensor.read()
    # Fórmula del BME688 (§3.4.1) en coma flotante.
    expected = 1e6 * (262144 >> 5) / (4096 + (600 - 512) * 3)
    assert math.isclose(reading["gas_ohm"], expected, rel_tol=1e-3)
    regs = dict(bus.writes)
    assert regs[0xE0] == 0xB6 and regs[0x71] == 0x20
    assert regs[0x64] == 0x59  # 100 ms = 25 × 4 → 25 + 64
    assert 0 < regs[0x5A] < 256
    assert regs[0x74] == (2 << 5 | 1 << 2 | 1)  # 2x temperatura, 1x presión, forzado


def test_wrong_chip_and_timeout():
    bus = FakeBme688()
    bus.regs[0xD0] = 0x60
    with pytest.raises(OSError):
        BME688(bus, sleep=lambda s: None)
    bus = FakeBme688()
    sensor = BME688(bus, sleep=lambda s: None)
    bus.write_byte_data = lambda addr, reg, value: None  # nunca mide
    with pytest.raises(TimeoutError):
        sensor.read()
