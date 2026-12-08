import math
import unittest
from firmware_calculations import (
    i2c_pullup_range, rc_cutoff_hz, rc_magnitude,
    queue_fill_seconds, ideal_current_average, jitter_ms,
)

class EngineeringCalculations(unittest.TestCase):
    def test_i2c_nominal(self):
        lower, upper = i2c_pullup_range(3.3, 0.4, .003, 300e-9, 100e-12)
        self.assertAlmostEqual(lower, 966.6667, places=2)
        self.assertAlmostEqual(upper, 3540.66, places=1)
        self.assertLess(lower, 2200)
        self.assertGreater(upper, 2200)

    def test_i2c_infeasible(self):
        lower, upper = i2c_pullup_range(3.3, .4, .003, 300e-9, 400e-12)
        self.assertGreater(lower, upper)

    def test_rc(self):
        cutoff = rc_cutoff_hz(1000, 100e-9)
        self.assertAlmostEqual(cutoff, 1591.5494, places=2)
        self.assertAlmostEqual(rc_magnitude(10000, cutoff), 0.157, delta=0.002)

    def test_queue(self):
        self.assertAlmostEqual(queue_fill_seconds(100, 80, 128), 6.4)
        self.assertTrue(math.isinf(queue_fill_seconds(80, 100, 128)))

    def test_current(self):
        self.assertAlmostEqual(ideal_current_average(100, .2, .01), 1.198)

    def test_jitter(self):
        self.assertEqual(jitter_ms([0, 20, 41], 20), [0, 1])

    def test_input_rejection(self):
        with self.assertRaises(ValueError):
            i2c_pullup_range(3.3, 0.4, 0, 300e-9, 100e-12)
        with self.assertRaises(ValueError):
            rc_cutoff_hz(0, 100e-9)

if __name__ == '__main__':
    unittest.main()
