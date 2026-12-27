"""The states of «ADC filter, reference return, and noise-aware placement»: a sensor, an RC filter and an MCP3201.

Figures from Microchip's DS21290F (20 pF sampling capacitor, 1 kohm switch, 1.5 clocks to sample, 1 uF at VDD
and nothing routed under the chip) and Texas Instruments' LM4040 sheet. A teaching design: nobody has built it.
"""
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
HEADER = "Connector_PinHeader_2.54mm:PinHeader_1x{:02d}_P2.54mm_Vertical"
BOX = (100.0, 102.0, 142.0, 122.0)
PLACE = {
    "J1": (103.4, 109.825, 0), "R1": (113, 112.365, 0), "C1": (117, 113.14, 270), "U1": (122, 113, 0), "C3": (117, 110.05, 90), "U2": (112.6, 107.6, 180), "R2": (108.8, 108.55, 0),
    "C2": (127, 110.05, 90), "J2": (138.4, 107.285, 0),
}
REFS = {
    "J1": (103.4, 107.2), "R1": (113, 114), "C1": (117, 115.6), "U1": (122, 116.8), "C3": (117, 107.6), "U2": (112.6, 104.8), "R2": (108.8, 107.1), "C2": (127, 107.6), "J2": (138.4, 104.7),
}


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet() -> Sheet:
    return Sheet("Sensor, filter, converter and reference", parts={
        "J1": Part("Connector_Generic:Conn_01x03", "Sensor 0-2.5 V", HEADER.format(3), u(10, 30), {"1": "3V3", "2": "SENSOR_A", "3": "GND"}, 180, text=(-3.81, -6.35), stubs={"1": 5.08}),
        "R1": Part("Device:R", "1k", R, u(29, 30), {"1": "SENSOR_A", "2": "ADC_IN"}, 90, text=(-2.54, -3.81)),
        "C1": Part("Device:C", "10n C0G", C, u(39, 34), {"1": "ADC_IN", "2": "GND"}, text=(2.54, 0)),
        "U1": Part("Analog_ADC:MCP3201", "MCP3201-B", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", u(52, 30),
                   {"1": "VREF", "2": "ADC_IN", "3": "GND", "4": "GND", "5": "SPI_CS", "6": "SPI_MISO", "7": "SPI_SCK", "8": "3V3"}, text=(5.08, -10.16)),
        "C2": Part("Device:C", "1u", C, u(66, 44), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "R2": Part("Device:R", "330R", R, u(27, 44), {"1": "3V3", "2": "VREF"}, text=(2.54, 0)),
        "U2": Part("Reference_Voltage:LM4040DBZ-2.5", "LM4040-2.5", "Package_TO_SOT_SMD:SOT-23", u(39, 46), {"1": "VREF", "2": "GND", "3": "NC"}, text=(2.54, -5.08)),
        "C3": Part("Device:C", "1u", C, u(54, 44), {"1": "VREF", "2": "GND"}, text=(2.54, 0)),
        "J2": Part("Connector_Generic:Conn_01x05", "To the MCU", HEADER.format(5), u(76, 30), {"1": "3V3", "2": "SPI_SCK", "3": "SPI_MISO", "4": "SPI_CS", "5": "GND"}, text=(2.54, 0), stubs={"1": 5.08, "5": 7.62}),
    }, flags={"3V3": u(14, 44), "GND": u(20, 46), "VREF": u(46, 52)}, rails=frozenset({"GND", "3V3"}), notes=[
        (u(9, 13), "R1 and C1: fc = 1 / (2 pi R C) = 15.9 kHz, tau = 10 us. One LSB = 2.5 V / 4096 = 0.61 mV."),
        (u(9, 15), "MCP3201 (DS21290F): it samples with 20 pF through 1 k, during 1.5 clocks. SCK up to 0.8 MHz at 2.7 V."),
        (u(9, 17), "Each sample takes a bite of 8 LSB out of C1: wait 28 us between samples, or use an amplifier."),
    ])


def _state(name, scratch, *, board="") -> State:
    main, others = sheets(name, _sheet())
    s = State(sch=main, sheets=others, classes=[NetClass("ANALOG", 0.25, 0.25)], assign={"/SENSOR_A": "ANALOG", "/ADC_IN": "ANALOG", "/VREF": "ANALOG"})
    if not board:
        return s
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS)
    for i, t in enumerate(("3V3", "IN", "GND")):
        d.text(t, (106.6, 109.825 + 2.54 * i), 0.9)
    for i, t in enumerate(("3V3", "SCK", "MISO", "CS", "GND")):
        d.text(t, (134.6 if i != 2 else 134.3, 107.285 + 2.54 * i), 0.9)
    if board in ("reference", "done"):
        d.track(["U1.1", (118.4, 111.095), (118.1, 110.825), "C3.1"], "VREF", 0.3)
        d.track(["C3.1", (115.425, 110.825), "U2.1"], "VREF", 0.3)
        d.track(["R2.2", "U2.1"], "VREF", 0.3)
        d.track(["U1.8", (125.6, 111.095), (125.9, 110.825), "C2.1"], "3V3", 0.3)
        d.track(["U1.3", (120.9, 113.635), (120.9, 114.905), "U1.4"], "GND", 0.3)
        lost = d.drop("GND", pads=["C1.2", "C2.2", "C3.2", "U1.4", "U2.2"])
        assert not lost, lost
        d.zone("GND", "F")
        d.zone("GND", "B")
        d.stitch("GND", [(101.5, 103.5), (140.5, 103.5), (101.5, 120.5), (120, 120.5), (140.5, 120.5), (130, 104)], 1.5)
    if board == "done":
        d.track(["J1.2", "R1.1"], "SENSOR_A")
        d.track(["R1.2", "C1.1", "U1.2"], "ADC_IN")
        d.widths = {"3V3": 0.4}
        left = d.route(skip=["GND", "VREF", "SENSOR_A", "ADC_IN"], avoid=lambda x, y, _l: 107 < x < 124.2 and 109.6 < y < 116)
        assert not left, left
    s.board = d.done()
    return s


STATES = {
    "f0-schematic": lambda n, s: _state(n, s),
    "f1-placed": lambda n, s: _state(n, s, board="placed"),
    "f2-reference": lambda n, s: _state(n, s, board="reference"),
    "f3-routed": lambda n, s: _state(n, s, board="done"),
}
