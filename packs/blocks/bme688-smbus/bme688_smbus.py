"""bme688_smbus: el sensor ambiental BME688 desde la Raspberry Pi, por I²C con smbus2.

Bloque bme688-smbus (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio. Es el mismo driver que el bloque bme688 en C
(mismos registros y mismas cuentas enteras de la hoja de datos BST-BME688-DS000, §3.3), escrito
en Python para la Pi:

    from smbus2 import SMBus             # pip install smbus2==0.5.1
    sensor = BME688(SMBus(1))            # bus 1: pines 3 (SDA) y 5 (SCL) de la Pi
    print(sensor.read())

En FirmLab, el mismo archivo corre en el navegador (Pyodide) contra el modelo del sensor: el
"SMBus" de allá habla con sim-core en vez de con /dev/i2c-1.

POR QUÉ ENTEROS EN PYTHON
    Python tiene floats de sobra, pero las cuentas son las del C para que los dos drivers den
    EXACTAMENTE el mismo número: así se pueden comparar las lecturas de la ESP32 y de la Pi.
    Dos detalles para imitar al C: >> en Python redondea hacia abajo como el corrimiento
    aritmético de gcc, pero / del C trunca hacia cero (por eso _div y no //), y los enteros de
    32 bits del C desbordan (por eso _i32 y _u32).
"""
from __future__ import annotations

import time

ADDR_LOW = 0x76   # SDO a GND
ADDR_HIGH = 0x77  # SDO a VCC
CHIP_ID = 0x61

REG_RES_HEAT_VAL = 0x00
REG_MEAS_STATUS_0 = 0x1D
REG_PRESS_MSB = 0x1F
REG_RES_HEAT_0 = 0x5A
REG_GAS_WAIT_0 = 0x64
REG_CTRL_GAS_1 = 0x71
REG_CTRL_HUM = 0x72
REG_CTRL_MEAS = 0x74
REG_CONFIG = 0x75
REG_CHIP_ID = 0xD0
REG_RESET = 0xE0
REG_COEFF_1 = 0x8A
REG_COEFF_2 = 0xE1


def _i32(v: int) -> int:
    v &= 0xFFFFFFFF
    return v - (1 << 32) if v & 0x80000000 else v


def _u32(v: int) -> int:
    return v & 0xFFFFFFFF


def _div(a: int, b: int) -> int:
    """División entera de C: trunca hacia cero (en Python, // redondea hacia abajo)."""
    q = abs(a) // abs(b)
    return q if (a >= 0) == (b >= 0) else -q


def _s8(b: int) -> int:
    return b - 256 if b > 127 else b


def _s16(lo: int, hi: int) -> int:
    v = hi << 8 | lo
    return v - 65536 if v > 32767 else v


def _os_code(samples: int) -> int:
    code = 1
    while samples > 1 and code < 5:
        samples >>= 1
        code += 1
    return code


class BME688:
    def __init__(self, bus, addr: int = ADDR_HIGH, os_temp=2, os_press=1, os_hum=1, heater_temp_c=300, heater_ms=100, sleep=time.sleep):
        self.bus = bus
        self.addr = addr
        self.os = (os_temp, os_press, os_hum)
        self.sleep = sleep
        self.t_fine = 0
        chip = bus.read_byte_data(addr, REG_CHIP_ID)
        if chip != CHIP_ID:
            raise OSError(f"no es un BME688: chip id 0x{chip:02x}")
        bus.write_byte_data(addr, REG_RESET, 0xB6)
        sleep(0.01)
        self.cal = self._read_calibration()
        bus.write_byte_data(addr, REG_CONFIG, 0x00)
        bus.write_byte_data(addr, REG_CTRL_HUM, _os_code(os_hum))
        if heater_temp_c > 0:
            bus.write_byte_data(addr, REG_RES_HEAT_0, self._res_heat(heater_temp_c))
            bus.write_byte_data(addr, REG_GAS_WAIT_0, self._gas_wait(heater_ms))
            bus.write_byte_data(addr, REG_CTRL_GAS_1, 0x20)

    def _read_calibration(self) -> dict:
        c1 = self.bus.read_i2c_block_data(self.addr, REG_COEFF_1, 23)
        c2 = self.bus.read_i2c_block_data(self.addr, REG_COEFF_2, 14)
        heat = self.bus.read_i2c_block_data(self.addr, REG_RES_HEAT_VAL, 3)
        return {
            "t1": c2[9] << 8 | c2[8], "t2": _s16(c1[0], c1[1]), "t3": _s8(c1[2]),
            "p1": c1[5] << 8 | c1[4], "p2": _s16(c1[6], c1[7]), "p3": _s8(c1[8]), "p4": _s16(c1[10], c1[11]),
            "p5": _s16(c1[12], c1[13]), "p6": _s8(c1[15]), "p7": _s8(c1[14]), "p8": _s16(c1[18], c1[19]),
            "p9": _s16(c1[20], c1[21]), "p10": c1[22],
            "h1": c2[2] << 4 | (c2[1] & 0x0F), "h2": c2[0] << 4 | (c2[1] >> 4), "h3": _s8(c2[3]), "h4": _s8(c2[4]),
            "h5": _s8(c2[5]), "h6": c2[6], "h7": _s8(c2[7]),
            "g1": _s8(c2[12]), "g2": _s16(c2[10], c2[11]), "g3": _s8(c2[13]),
            "res_heat_val": _s8(heat[0]), "res_heat_range": (heat[2] >> 4) & 0x03,
        }

    # --- Compensación (§3.3): las mismas cuentas que bme688.c -----------------------------------
    def temperature_cc(self, adc: int) -> int:
        k = self.cal
        var1 = (adc >> 3) - (k["t1"] << 1)
        var2 = (var1 * k["t2"]) >> 11
        var3 = ((var1 >> 1) * (var1 >> 1)) >> 12
        var3 = (var3 * (k["t3"] << 4)) >> 14
        self.t_fine = _i32(var2 + var3)
        return _i32((self.t_fine * 5 + 128) >> 8)

    def pressure_pa(self, adc: int) -> int:
        k = self.cal
        var1 = (self.t_fine >> 1) - 64000
        var2 = _i32(_i32(_i32((var1 >> 2) * (var1 >> 2)) >> 11) * k["p6"]) >> 2
        var2 = _i32(var2 + _i32(var1 * k["p5"] << 1))
        var2 = _i32((var2 >> 2) + (k["p4"] << 16))
        var1 = _i32((_i32(_i32(_i32((var1 >> 2) * (var1 >> 2)) >> 13) * (k["p3"] << 5)) >> 3) + (_i32(k["p2"] * var1) >> 1))
        var1 = var1 >> 18
        var1 = _i32((32768 + var1) * k["p1"]) >> 15
        if var1 == 0:
            return 0
        press = _u32(1048576 - adc)
        press = _u32((press - _u32(var2 >> 12)) * 3125)
        press = _u32((press // _u32(var1)) << 1) if press >= 1 << 30 else _u32((press << 1) // _u32(var1))
        p = _i32(press)
        var1 = _i32(k["p9"] * _i32(((p >> 3) * (p >> 3)) >> 13)) >> 12
        var2 = _i32((p >> 2) * k["p8"]) >> 13
        var3 = _i32((p >> 8) * (p >> 8) * (p >> 8) * k["p10"]) >> 17
        return _i32(p + ((var1 + var2 + var3 + (k["p7"] << 7)) >> 4))

    def humidity_mpct(self, adc: int) -> int:
        k = self.cal
        ts = (self.t_fine * 5 + 128) >> 8
        var1 = adc - (k["h1"] << 4) - (_div(ts * k["h3"], 100) >> 1)
        var2 = (k["h2"] * (_div(ts * k["h4"], 100) + _div((ts * _div(ts * k["h5"], 100)) >> 6, 100) + (1 << 14))) >> 10
        var3 = _i32(var1 * var2)
        var4 = (k["h6"] << 7)
        var4 = (var4 + _div(ts * k["h7"], 100)) >> 4
        var5 = ((var3 >> 14) * (var3 >> 14)) >> 10
        var6 = (var4 * var5) >> 1
        hum = (((var3 + var6) >> 10) * 1000) >> 12
        return max(0, min(100000, hum))

    @staticmethod
    def gas_ohm(adc: int, gas_range: int) -> int:
        var1 = 262144 >> gas_range
        var2 = 4096 + (adc - 512) * 3
        return (10000 * var1 // var2) * 100

    def _res_heat(self, temp_c: int) -> int:
        k = self.cal
        temp_c = min(temp_c, 400)
        var1 = _div(25 * k["g3"], 1000) * 256
        var2 = (k["g1"] + 784) * _div(_div((k["g2"] + 154009) * temp_c * 5, 100) + 3276800, 10)
        var3 = var1 + _div(var2, 2)
        var4 = _div(var3, k["res_heat_range"] + 4)
        var5 = 131 * k["res_heat_val"] + 65536
        res_x100 = (_div(var4, var5) - 250) * 34
        return _div(res_x100 + 50, 100) & 0xFF

    @staticmethod
    def _gas_wait(ms: int) -> int:
        if ms >= 0xFC0:
            return 0xFF
        factor = 0
        while ms > 0x3F:
            ms >>= 2
            factor += 1
        return ms + factor * 64

    # --- Medir ------------------------------------------------------------------------------------
    def read(self, timeout_s: float = 0.5) -> dict:
        """Una medición en modo forzado. Devuelve °C, hPa, %HR y ohmios (None si el gas no es válido)."""
        os_t, os_p, _ = self.os
        self.bus.write_byte_data(self.addr, REG_CTRL_MEAS, _os_code(os_t) << 5 | _os_code(os_p) << 2 | 0x01)
        waited = 0.0
        while True:
            self.sleep(0.01)
            waited += 0.01
            if self.bus.read_byte_data(self.addr, REG_MEAS_STATUS_0) & 0x80:
                break
            if waited >= timeout_s:
                raise TimeoutError("el BME688 no terminó la medición")
        d = self.bus.read_i2c_block_data(self.addr, REG_PRESS_MSB, 15)
        press_adc = d[0] << 12 | d[1] << 4 | d[2] >> 4
        temp_adc = d[3] << 12 | d[4] << 4 | d[5] >> 4
        hum_adc = d[6] << 8 | d[7]
        gas_adc = d[13] << 2 | d[14] >> 6
        gas_ok = (d[14] & 0x30) == 0x30
        t = self.temperature_cc(temp_adc)
        return {
            "temperature_c": t / 100,
            "pressure_hpa": self.pressure_pa(press_adc) / 100,
            "humidity_pct": self.humidity_mpct(hum_adc) / 1000,
            "gas_ohm": self.gas_ohm(gas_adc, d[14] & 0x0F) if gas_ok else None,
        }
