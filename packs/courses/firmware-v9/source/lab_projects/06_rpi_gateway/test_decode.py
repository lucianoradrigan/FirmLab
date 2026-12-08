import unittest
from can_logger import FRAME, decode

class DecodeTests(unittest.TestCase):
    def test_normal(self):
        self.assertEqual(decode(FRAME.pack(0x123, 2, b"\x01\x02")), 513)
    def test_wrong_id(self):
        self.assertIsNone(decode(FRAME.pack(0x124, 2, b"\x01\x02")))
    def test_short_payload(self):
        self.assertIsNone(decode(FRAME.pack(0x123, 1, b"\x01")))
    def test_rtr(self):
        self.assertIsNone(decode(FRAME.pack(0x40000123, 2, b"")))
    def test_bad_packet(self):
        with self.assertRaises(ValueError): decode(b"bad")

if __name__ == "__main__": unittest.main()
