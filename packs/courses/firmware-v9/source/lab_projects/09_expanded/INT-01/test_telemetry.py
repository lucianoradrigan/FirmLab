import json
import unittest
from telemetry import decode,Tracker

def frame(seq=0, **kw):
    d=dict(schema=1,node='nodeA',boot='boot1',seq=seq,t_us=100,value=1.5)
    d.update(kw)
    return json.dumps(d).encode()

class Tests(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(decode(frame())['value'],1.5)
    def test_bad_schema(self):
        with self.assertRaises(ValueError): decode(frame(schema=2))
    def test_invalid_number(self):
        with self.assertRaises(ValueError): decode(frame(value=float('nan')))
    def test_duplicate(self):
        tr=Tracker(); self.assertEqual(tr.accept(decode(frame())),('accepted',0))
        self.assertEqual(tr.accept(decode(frame())),('duplicate_or_late',0))
    def test_gap(self):
        tr=Tracker(); tr.accept(decode(frame()))
        self.assertEqual(tr.accept(decode(frame(3))),('accepted',2))
    def test_boot(self):
        tr=Tracker(); tr.accept(decode(frame(100)))
        self.assertEqual(tr.accept(decode(frame(0,boot='b2'))),('accepted',0))
    def test_size(self):
        with self.assertRaises(ValueError): decode(b'x'*4097)
