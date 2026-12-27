"""The states of the laboratory «ADC noise, settling, filtering and repeatable evidence».

The converter and its reference are those of adc-filter/; a 10 Hz sensor gets an anti-alias filter and an
amplifier, and a 5 V load switched by PWM is the neighbour that makes noise. Rev A lays the sensor beside the
load on purpose. Figures from DS21290F (MCP3201) and DS20001733L (MCP6001). Nobody has built it.
"""
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
SOT23 = "Package_TO_SOT_SMD:SOT-23"
HEADER = "Connector_PinHeader_2.54mm:PinHeader_1x{:02d}_P2.54mm_Vertical"
TP = "TestPoint:TestPoint_Pad_D1.5mm"
BOX = (100.0, 102.0, 156.0, 134.0)
COMMON = {"J1": (103.4, 110.41, 0), "U3": (121, 112, 0), "C5": (123, 109.2, 0), "U1": (135.6, 113.585, 0), "C3": (130.6, 110.6, 90), "U2": (126.6, 107.8, 180), "R2": (130.6, 106.6, 270),
          "C2": (140.6, 111, 90), "J2": (152.4, 107.5, 0), "J3": (152.4, 125.4, 0), "Q1": (141, 126.4, 0), "R5": (136.8, 125.45, 0), "R6": (136.8, 127.6, 0), "D1": (146, 130.6, 0), "C6": (148.2, 126.4, 90)}
GOOD = COMMON | {"R3": (112.5, 112.95, 0), "C4": (116, 113.725, 270), "R1": (126.6, 112.95, 0), "C1": (130.6, 113.725, 270), "J4": (138, 131.6, 90),
                 "TP1": (108.4, 117.4, 0), "TP2": (128, 116.8, 0), "TP3": (134.4, 107.2, 0), "TP4": (134.6, 120, 0)}
BAD = COMMON | {"R3": (128, 121.6, 0), "C4": (123.6, 119.6, 90), "R1": (126.6, 112.95, 0), "C1": (143, 121.4, 90), "Q1": (141, 126.4, 180), "D1": (146, 130.6, 180), "J4": (104.6, 131.2, 90)}
REFS = {"J1": (103.4, 107.8), "U3": (121, 114.6), "C5": (123, 107.8), "U1": (135.6, 117.4), "C3": (132.4, 109.8), "U2": (126.6, 105.1), "R2": (130.6, 104.2), "C2": (140.6, 108.7), "J2": (152.4, 105), "J3": (152.4, 122.8),
        "Q1": (141, 123.9), "R5": (136.8, 124), "R6": (136.8, 129), "D1": (146, 133), "C6": (148.2, 123.9), "R3": (112.5, 111.5), "C4": (116, 116.2), "R1": (126.6, 114.6), "C1": (130.6, 116.2), "J4": (135, 131.6),
        "TP1": (108.4, 119.4), "TP2": (128, 118.8), "TP3": (134.4, 105.2), "TP4": (131.8, 120)}
REFS_A = REFS | {"R3": (128, 120.1), "C4": (125.3, 119.6), "C1": (141.2, 121.4), "J4": (109.6, 131.2)}
LABELS = {"TP1": "RAW", "TP2": "FILT", "TP3": "VREF", "TP4": "GND"}


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet(notes: bool, points: bool) -> Sheet:
    p = {
        "J1": Part("Connector_Generic:Conn_01x03", "Sensor 0-2.5 V, 10 Hz", HEADER.format(3), u(12, 28), {"1": "3V3", "2": "SENSOR_RAW", "3": "GND"}, 180, text=(-3.81, -6.35), stubs={"1": 5.08}),
        "R3": Part("Device:R", "10k", R, u(30, 28), {"1": "SENSOR_RAW", "2": "ANTI_ALIAS"}, 90, text=(-2.54, -3.81)),
        "C4": Part("Device:C", "1u", C, u(38, 34), {"1": "ANTI_ALIAS", "2": "GND"}, text=(2.54, 0)),
        "U3": Part("Amplifier_Operational:MCP6001-OT", "MCP6001-OT", "Package_TO_SOT_SMD:SOT-23-5", u(47, 28), {"1": "BUFFER", "2": "GND", "3": "ANTI_ALIAS", "4": "BUFFER", "5": "3V3"}, text=(2.54, -6.35)),
        "R1": Part("Device:R", "1k", R, u(59, 28), {"1": "BUFFER", "2": "ADC_FILTERED"}, 90, text=(-2.54, -3.81)),
        "C1": Part("Device:C", "10n C0G", C, u(68, 34), {"1": "ADC_FILTERED", "2": "GND"}, text=(2.54, 0)),
        "U1": Part("Analog_ADC:MCP3201", "MCP3201-B", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", u(82, 28),
                   {"1": "VREF", "2": "ADC_FILTERED", "3": "GND", "4": "GND", "5": "SPI_CS", "6": "SPI_MISO", "7": "SPI_SCK", "8": "3V3"}, text=(5.08, -10.16)),
        "J2": Part("Connector_Generic:Conn_01x06", "To the MCU", HEADER.format(6), u(104, 28), {"1": "3V3", "2": "SPI_SCK", "3": "SPI_MISO", "4": "SPI_CS", "5": "PWM", "6": "GND"}, text=(2.54, 0), stubs={"1": 5.08, "6": 7.62}),
        "R2": Part("Device:R", "330R", R, u(12, 46), {"1": "3V3", "2": "VREF"}, text=(2.54, 0)),
        "U2": Part("Reference_Voltage:LM4040DBZ-2.5", "LM4040-2.5", SOT23, u(23, 48), {"1": "VREF", "2": "GND", "3": "NC"}, text=(2.54, -5.08)),
        "C3": Part("Device:C", "1u", C, u(33, 46), {"1": "VREF", "2": "GND"}, text=(2.54, 0)),
        "C2": Part("Device:C", "1u", C, u(40, 46), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "C5": Part("Device:C", "100n", C, u(47, 46), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "J3": Part("Connector_Generic:Conn_01x02", "5 V for the load", HEADER.format(2), u(63, 45), {"1": "5V", "2": "GND"}, 180, text=(-3.81, -5.08), stubs={"2": 7.62}),
        "C6": Part("Device:C", "10u", "Capacitor_SMD:C_0805_2012Metric", u(74, 46), {"1": "5V", "2": "GND"}, text=(2.54, 0)),
        "D1": Part("Diode:SS14", "SS14", "Diode_SMD:D_SMA", u(82, 46), {"1": "5V", "2": "PWM_SW"}, 270, text=(2.54, 0)),
        "J4": Part("Connector_Generic:Conn_01x02", "Load, 200 mA", HEADER.format(2), u(104, 42), {"1": "5V", "2": "PWM_SW"}, text=(2.54, 0)),
        "Q1": Part("Transistor_FET:AO3400A", "AO3400A", SOT23, u(96, 52), {"1": "GATE", "2": "GND", "3": "PWM_SW"}, text=(5.08, 0)),
        "R5": Part("Device:R", "100R", R, u(86, 54), {"1": "PWM", "2": "GATE"}, 90, text=(-2.54, -3.81)),
        "R6": Part("Device:R", "10k", R, u(75, 56), {"1": "PWM", "2": "GND"}, text=(2.54, 0)),
    }
    if points:
        for i, (ref, net) in enumerate((("TP1", "SENSOR_RAW"), ("TP2", "ADC_FILTERED"), ("TP3", "VREF"), ("TP4", "GND"))):
            p[ref] = Part("Connector:TestPoint", net, TP, u(12 + 12 * i, 58), {"1": net}, text=(2.54, -2.54), bom=False)
    text = [(u(8, 12), "R3 and C4: 15.9 Hz, for a sensor of 10 Hz read 200 times per second (Nyquist: 100 Hz). U3 drives the converter.")]
    if notes:
        text += [(u(8, 14), "MCP3201 (DS21290F): 20 pF through 1 k, in 1.5 clocks. At 0.8 MHz, 1.9 us. Leakage of IN+: 1 uA maximum."),
                 (u(8, 16), "Largest source resistance: figure 4-2 of the sheet. Reference noise: not specified for our board, requires test."),
                 (u(8, 18), "One LSB = 2.5 V / 4096 = 0.61 mV.")]
    return Sheet("SensorNode_ADC_V9: a quiet sensor beside a noisy load", parts=p, notes=text, rails=frozenset({"GND", "3V3"}),
                 flags={"3V3": u(54, 48), "GND": u(58, 54), "VREF": u(28, 54), "5V": u(68, 42)})


def _state(name, scratch, *, notes=True, points=False, rev="", routed=False) -> State:
    main, others = sheets(name, _sheet(notes, points))
    s = State(sch=main, sheets=others, classes=[NetClass("ANALOG_IN", 0.25, 0.2), NetClass("SWITCH_NODE", 0.8, 0.2)],
              assign={"/SENSOR_RAW": "ANALOG_IN", "/ANTI_ALIAS": "ANALOG_IN", "/ADC_FILTERED": "ANALOG_IN", "/VREF": "ANALOG_IN", "/PWM_SW": "SWITCH_NODE", "/5V": "SWITCH_NODE"})
    if not rev:
        return s
    a = rev == "A"
    d = Design(name, netlist(name, main, others), BOX, {k: v for k, v in (BAD if a else GOOD).items() if points or not k.startswith("TP")}, scratch=scratch,
               refs={k: v for k, v in (REFS_A if a else REFS).items() if points or not k.startswith("TP")})
    d.text(f"Rev {rev}", (110, 104.2), 1.2)
    if a:
        d.text("ANALYSIS ONLY", (119.3, 104.2), 1.0)
    d.text("SENSOR", (107.6, 107.8), 0.9)
    d.text("5V", (149.9, 122.8) if a else (149.4, 129.2), 0.9)
    if points:
        for ref, t in LABELS.items():
            x, y, _ = GOOD[ref]
            d.text(t, (x + (3 if ref != "TP2" else -3.2), y), 0.9)
    if routed:
        d.widths = {"3V3": 0.3, "5V": 0.8, "PWM_SW": 0.8, "VREF": 0.3, "GND": 0.4}
        (_bad if a else _good)(d, points)
    s.board = d.done()
    return s


def _chip(d: Design) -> None:
    """What both revisions share: amplifier, reference and supply pins."""
    d.track(["U3.1", (121, 111.05), (121, 112.95), "U3.4"], "BUFFER")
    d.track(["U3.4", "R1.1"], "BUFFER")
    d.track(["C5.1", "U3.5"], "3V3", 0.3)
    d.track(["U1.1", (132, 111.68), (131.7, 111.375), "C3.1"], "VREF", 0.3)
    d.track(["C3.1", (130.1, 111.375), "U2.1"], "VREF", 0.3)
    d.track(["R2.2", (129.2, 108.75), "U2.1"], "VREF", 0.3)
    d.track(["U1.8", (138.5, 111.68), "C2.1"], "3V3", 0.3)
    d.track(["U1.3", (134.5, 114.22), (134.5, 115.49), "U1.4"], "GND", 0.3)


def _good(d: Design, points: bool) -> None:
    _chip(d)
    d.track(["J1.2", "R3.1"], "SENSOR_RAW")
    d.track(["R3.2", "C4.1", "U3.3"], "ANTI_ALIAS")
    d.track(["R1.2", "C1.1", "U1.2"], "ADC_FILTERED")
    if points:
        d.track([(108.4, 112.95), "TP1.1"], "SENSOR_RAW")
        d.track([(128.2, 112.95), (128, 113.2), "TP2.1"], "ADC_FILTERED")
        d.track([(131.1, 111.375), (132.6, 109.9), (132.6, 108.4), (133.5, 107.5), "TP3.1"], "VREF")
    skip = ["GND", "SENSOR_RAW", "ANTI_ALIAS", "BUFFER", "ADC_FILTERED", "VREF"]
    left = d.route(skip=skip, avoid=lambda x, y, layer: 104.4 < x < 137 and 109.8 < y < 121)
    assert not left, left
    lost = d.drop("GND", pads=["C1.2", "C2.2", "C3.2", "C4.2", "C5.2", "C6.2", "U1.4", "U2.2", "U3.2", "Q1.2", "R6.2", *(["TP4.1"] if points else [])])
    assert not lost, lost
    d.zone("GND", "F")
    d.zone("GND", "B")
    d.stitch("GND", [(102, 104), (116, 106), (146, 104), (102, 132), (116, 128), (128, 128), (154, 132), (146, 120)], 1.5)


def _bad(d: Design, points: bool) -> None:
    _chip(d)
    # The sensor travels beside the switched line, and its capacitor returns through the load's own track.
    d.track(["Q1.3", (139.2, 126.6), (139.2, 128.9), (133, 128.9), (131.2, 124.4), (110, 124.4), (107.14, 127.3), "J4.2"], "PWM_SW", 0.8)
    d.track([(139.2, 128.9), (140.9, 130.6), "D1.2"], "PWM_SW", 0.8)
    d.track(["J1.2", (105.6, 115.2), (105.6, 119.8), (109, 123.2), (125.6, 123.2), "R3.1"], "SENSOR_RAW")
    d.track(["C1.2", (144.4, 120.6), (144.4, 125.45)], "GND", 0.3)
    d.track(["Q1.2", "C6.2", (149.6, 125.45), (149.6, 126.2), "J3.2"], "GND", 0.4)
    left = d.route(skip=["GND", "BUFFER", "VREF", "PWM_SW", "SENSOR_RAW"])
    assert not left, left
    lost = d.drop("GND", pads=["C2.2", "C3.2", "C4.2", "C5.2", "U1.4", "U2.2", "U3.2", "R6.2"])
    assert not lost, lost
    d.zone("GND", "B")


STATES = {
    "n0-schematic": lambda n, s: _state(n, s, notes=False),
    "n1-notes": lambda n, s: _state(n, s),
    "n2-rev-a": lambda n, s: _state(n, s, rev="A", routed=True),
    "n3-placed": lambda n, s: _state(n, s, rev="B"),
    "n4-rev-b": lambda n, s: _state(n, s, rev="B", routed=True),
    "n5-points": lambda n, s: _state(n, s, rev="B", routed=True, points=True),
}
