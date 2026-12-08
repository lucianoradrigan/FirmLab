#!/usr/bin/env python3
"""Educational design budgets for v9 PCB handbook.

Values are transparent assumptions. This is NOT a replacement for exact
component datasheets, PCB field solvers, full battery models or lab tests.
Uses only Python standard library. Run: python3 serial_adc_battery_v9.py
"""
from __future__ import annotations
import math


def i2c_resistance_window(vdd_v, vol_max_v, iol_min_a, tr_max_s, bus_cap_f):
    """Simplified 30--70 percent lumped RC I2C pull-up feasibility window."""
    if iol_min_a <= 0 or bus_cap_f <= 0 or tr_max_s <= 0:
        raise ValueError('currents, capacitance and rise time must be positive')
    r_min = (vdd_v - vol_max_v) / iol_min_a
    r_max = tr_max_s / (0.8473 * bus_cap_f)
    return r_min, r_max, r_min <= r_max


def i2c_rise_time(r_ohm, cap_f):
    return 0.8473 * r_ohm * cap_f


def rs485_idle_voltage(vcc_v, r_pullup_ohm, r_pulldown_ohm, r_diff_ohm):
    """Ideal unloaded failsafe divider: ignores receiver leakage and tolerances."""
    return vcc_v * r_diff_ohm / (r_pullup_ohm + r_diff_ohm + r_pulldown_ohm)


def adc_settle_time(r_ohm, c_f, bits):
    """Illustrative full-scale step -> half-LSB for single-pole S/H model."""
    return r_ohm * c_f * math.log(2 ** (bits + 1))


def rc_cutoff(r_ohm, c_f):
    return 1 / (2 * math.pi * r_ohm * c_f)


def charger_current_ma(r_prog_kohm):
    """MCP73831 approximate IREG relation, not actual battery/thermal current."""
    if r_prog_kohm <= 0:
        raise ValueError('RPROG must be positive')
    return 1000 / r_prog_kohm


def ldo_loss_w(v_in, v_out, load_a):
    """Approximate regulated LDO load-path heat, neglecting IGND."""
    return max(v_in - v_out, 0) * load_a


def main():
    print('v9 educational design worksheet - not a hardware qualification')
    print('I2C Fast-mode example at 3.3V; VOLmax=.4V, IOL=3mA, trmax=300ns')
    for cable_m in (0, 2, 4, 6):
        cap_pf = 100 + 50 * cable_m
        rmin, rmax, feasible = i2c_resistance_window(3.3, .4, .003, 300e-9, cap_pf * 1e-12)
        print(f'  {cable_m}m: Cbus={cap_pf}pF, Rp=[{rmin:.0f},{rmax:.0f}]ohm, feasible={feasible}')
    print(f'2.2kohm @ 100pF: rise={i2c_rise_time(2200, 100e-12)*1e9:.1f}ns')
    print(f'RS485 ideal 3.3V, 390/390, 60ohm: Vidle={rs485_idle_voltage(3.3,390,390,60):.3f}V')
    print(f'ADC 12 bit, 10kohm/10pF: settling={adc_settle_time(10e3,10e-12,12)*1e6:.3f}us')
    print(f'ADC 1kohm/100nF: fc={rc_cutoff(1e3,100e-9):.1f}Hz')
    print(f'Charger MCP73831 RPROG=10kohm: IREG~{charger_current_ma(10):.0f}mA')
    print(f'LDO (4.2-3.3)V x .2A: P~{ldo_loss_w(4.2,3.3,.2):.2f}W')
    print('TLV75533P headroom example 3.3V+0.238V = 3.538V at datasheet stated point')


if __name__ == '__main__':
    main()
