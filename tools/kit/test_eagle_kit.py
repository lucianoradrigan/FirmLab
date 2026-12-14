"""eagle_kit.py on a made-up two-component board: python3 -I -m unittest discover -s tools/kit"""
from __future__ import annotations

import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent

BRD = """<?xml version="1.0" encoding="utf-8"?>
<eagle version="9.7.0"><drawing><board>
<plain>
 <wire x1="0" y1="0" x2="40" y2="0" layer="20"/><wire x1="40" y1="0" x2="40" y2="30" layer="20"/>
 <wire x1="40" y1="30" x2="0" y2="30" layer="20"/><wire x1="0" y1="30" x2="0" y2="0" layer="20"/>
</plain>
<libraries>
 <library name="mcu"><packages><package name="QFN">
  <smd name="1" x="-1" y="0" dx="0.5" dy="0.3" layer="1"/><smd name="2" x="1" y="0" dx="0.5" dy="0.3" layer="1"/>
  <smd name="3" x="0" y="1" dx="0.5" dy="0.3" layer="1"/><smd name="4" x="0" y="-1" dx="0.5" dy="0.3" layer="1"/>
 </package></packages></library>
 <library name="con"><packages><package name="HDR4">
  <pad name="1" x="-3.75" y="0" drill="0.9"/><pad name="2" x="-1.25" y="0" drill="0.9"/>
  <pad name="3" x="1.25" y="0" drill="0.9"/><pad name="4" x="3.75" y="0" drill="0.9"/>
 </package></packages></library>
 <library name="rcl"><packages><package name="R0402">
  <smd name="1" x="-0.5" y="0" dx="0.5" dy="0.5" layer="1"/><smd name="2" x="0.5" y="0" dx="0.5" dy="0.5" layer="1"/>
 </package></packages></library>
</libraries>
<elements>
 <element name="U1" library="mcu" package="QFN" value="MCU" x="30" y="15"/>
 <element name="J1" library="con" package="HDR4" value="HDR" x="10" y="27"/>
 <element name="R1" library="rcl" package="R0402" value="1k" x="20" y="20"/>
 <element name="R2" library="rcl" package="R0402" value="1k" x="20" y="10" rot="MR0"/>
</elements>
<signals>
 <signal name="GND"><contactref element="U1" pad="1"/><contactref element="J1" pad="1"/><contactref element="R2" pad="2"/></signal>
 <signal name="3V3"><contactref element="U1" pad="2"/><contactref element="J1" pad="2"/></signal>
 <signal name="SDA"><contactref element="U1" pad="3"/><contactref element="J1" pad="3"/></signal>
 <signal name="IO5"><contactref element="U1" pad="4"/><contactref element="R1" pad="1"/><contactref element="R2" pad="1"/></signal>
 <signal name="N$1"><contactref element="R1" pad="2"/><contactref element="J1" pad="4"/></signal>
</signals>
</board></drawing></eagle>
"""

SCH = """<?xml version="1.0" encoding="utf-8"?>
<eagle version="9.7.0"><drawing><schematic>
<libraries><library name="mcu"><devicesets><deviceset name="MCU"><devices><device name="">
 <connects><connect gate="G" pin="GND" pad="1"/><connect gate="G" pin="3V3" pad="2"/>
 <connect gate="G" pin="IO8" pad="3"/><connect gate="G" pin="IO5" pad="4"/></connects>
</device></devices></deviceset></devicesets></library></libraries>
<parts><part name="U1" library="mcu" deviceset="MCU" device=""/></parts>
</schematic></drawing></eagle>
"""


class EagleKit(unittest.TestCase):
    def test_draft(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            (t / "b.brd").write_text(BRD, encoding="utf-8")
            (t / "b.sch").write_text(SCH, encoding="utf-8")
            subprocess.run([sys.executable, "-I", str(HERE / "eagle_kit.py"), str(t / "b.brd"), "--sch", str(t / "b.sch"),
                            "--mcu", "esp32s3", "--mcu-ref", "U1", "--headers", "J1", "--out", str(t / "out")],
                           check=True, capture_output=True)
            with open(t / "out" / "pins.csv", encoding="utf-8") as f:
                pins = {r["position"]: r for r in csv.DictReader(f)}
            self.assertEqual((pins["1"]["type"], pins["1"]["mcu_pin"]), ("gnd", ""))  # not GPIO5 through R2
            self.assertEqual((pins["2"]["type"], pins["2"]["voltage"]), ("power", "3.3"))
            self.assertEqual((pins["3"]["type"], pins["3"]["mcu_pin"]), ("io", "GPIO8"))
            self.assertEqual((pins["4"]["mcu_pin"], pins["4"]["notes"]), ("GPIO5", "through R1 (1k)"))
            header = json.loads((t / "out" / "headers.json").read_text(encoding="utf-8"))[0]
            self.assertEqual(header, {"id": "J1", "rows": 1, "pitch_mm": 2.5, "side": "top",
                                      "position": {"x": 6.25, "y": 3.0}})
            parts = {p["ref"]: p for p in json.loads((t / "out" / "parts.json").read_text(encoding="utf-8"))}
            self.assertEqual(parts["U1"]["at"], [10.0, 0.0])
            self.assertEqual(parts["R2"]["side"], "bottom")
            svg = (t / "out" / "top.svg").read_text(encoding="utf-8")
            self.assertNotIn("<script", svg)
            self.assertIn(">U1<", svg)


if __name__ == "__main__":
    unittest.main()
