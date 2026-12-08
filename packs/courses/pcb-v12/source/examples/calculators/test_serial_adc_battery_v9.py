#!/usr/bin/env python3
"""Fast reproducibility checks for v9 teaching numbers (standard library only)."""
import unittest
from serial_adc_battery_v9 import *


class TutorialArithmetic(unittest.TestCase):
    def test_i2c_window_local(self):
        lo, hi, valid = i2c_resistance_window(3.3, .4, .003, 300e-9, 100e-12)
        self.assertAlmostEqual(lo, 966.6666667, places=5)
        self.assertAlmostEqual(hi, 3540.65856, delta=.5)
        self.assertTrue(valid)

    def test_i2c_cable(self):
        lo, hi, valid = i2c_resistance_window(3.3, .4, .003, 300e-9, 400e-12)
        self.assertFalse(valid)
        self.assertLess(hi, lo)

    def test_adc(self):
        self.assertAlmostEqual(adc_settle_time(10000, 10e-12, 12)*1e6, .9011, places=3)
        self.assertAlmostEqual(rc_cutoff(1000, 100e-9), 1591.549, places=2)

    def test_charger_and_ldo(self):
        self.assertEqual(charger_current_ma(10), 100)
        self.assertAlmostEqual(ldo_loss_w(4.2, 3.3, .2), .18)


if __name__ == '__main__':
    unittest.main()
