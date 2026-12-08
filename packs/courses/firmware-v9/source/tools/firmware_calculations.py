"""Small, host-only calculations that support firmware lab discussions.

These are pedagogical models, not replacements for device datasheets,
measurements, protocol conformance tools or real-time schedulability analysis.
Run: python tools/firmware_calculations.py
"""
import math
from dataclasses import dataclass


def i2c_pullup_range(vdd: float, vol_max: float, iol_max_a: float,
                     tr_max_s: float, capacitance_f: float) -> tuple[float, float]:
    """Approximate minimum and maximum pull-up in ohms for a lumped RC bus."""
    if not (0 <= vol_max < vdd and iol_max_a > 0 and tr_max_s > 0 and capacitance_f > 0):
        raise ValueError('Specify physically consistent positive values')
    r_min = (vdd - vol_max) / iol_max_a
    r_max = tr_max_s / (0.8473 * capacitance_f)
    return r_min, r_max


def rc_cutoff_hz(r_ohm: float, c_farads: float) -> float:
    if r_ohm <= 0 or c_farads <= 0:
        raise ValueError('R and C must be positive')
    return 1 / (2 * math.pi * r_ohm * c_farads)


def rc_magnitude(f_hz: float, cutoff_hz: float) -> float:
    if f_hz < 0 or cutoff_hz <= 0:
        raise ValueError('Frequencies must be valid')
    return 1 / math.sqrt(1 + (f_hz / cutoff_hz)**2)


def queue_fill_seconds(producer_hz: float, consumer_hz: float,
                       capacity: int) -> float:
    if producer_hz < 0 or consumer_hz < 0 or capacity <= 0:
        raise ValueError('Rates must be >= 0 and capacity > 0')
    if producer_hz <= consumer_hz:
        return math.inf
    return capacity / (producer_hz - consumer_hz)


def ideal_current_average(active_ma: float, sleep_ma: float,
                          duty_fraction: float) -> float:
    if active_ma < 0 or sleep_ma < 0 or not 0 <= duty_fraction <= 1:
        raise ValueError('Invalid current or duty fraction')
    return active_ma * duty_fraction + sleep_ma * (1 - duty_fraction)


def jitter_ms(times_ms: list[float], period_ms: float) -> list[float]:
    if period_ms <= 0:
        raise ValueError('Period must be > 0')
    return [b - a - period_ms for a, b in zip(times_ms[:-1], times_ms[1:])]


if __name__ == '__main__':
    lo, hi = i2c_pullup_range(3.3, 0.4, 0.003, 300e-9, 100e-12)
    fc = rc_cutoff_hz(1000, 100e-9)
    print(f'I2C illustrative range: {lo:.1f} ... {hi:.1f} ohm')
    print(f'ADC RC cutoff: {fc:.1f} Hz, magnitude at 10 kHz: {rc_magnitude(10000, fc):.3f}')
    print(f'Queue time-to-fill (50 Hz vs 12.5 Hz, 32 slots): {queue_fill_seconds(50, 12.5, 32):.2f} s')
    print(f'Average current: {ideal_current_average(100, 0.2, 0.01):.3f} mA')
