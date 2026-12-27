"""The states of the laboratory «Serial-link routing»: I2C on the board, UART to a short header, RS-485 to a long cable.

One board with the three links, each in its own sheet; the MCU is on another board, behind J1. The transceiver
is a THVD1400 (Texas Instruments SLLSF78B): 3.3 V, 500 kbit/s, slow edges and its own failsafe. A teaching
design: nobody has built it.
"""
from kit import Child, Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
HEADER = "Connector_PinHeader_2.54mm:PinHeader_1x{:02d}_P2.54mm_Vertical"
RAILS = frozenset({"GND", "3V3"})
BOX = (100.0, 100.0, 152.0, 138.0)
MCU = {"1": "3V3", "2": "GND", "3": "I2C_SDA", "4": "I2C_SCL", "5": "UART_TX", "6": "UART_RX", "7": "BUS_RX", "8": "BUS_DE", "9": "BUS_TX"}
PINS = {
    "I2C_LOCAL": {"I2C_SDA": "bidirectional", "I2C_SCL": "input"},
    "UART_TEST": {"UART_TX": "input", "UART_RX": "output"},
    "RS485_CABLE": {"BUS_RX": "output", "BUS_DE": "input", "BUS_TX": "input"},
}
PLACE = {
    "J1": (103.4, 107, 0),
    "R1": (114, 104, 90), "R2": (118, 104, 90), "R3": (116, 104, 90), "R4": (120, 104, 90), "U1": (126, 105, 0), "C1": (130.6, 105, 90), "J2": (146.4, 103.2, 0),
    "R5": (118, 116.6, 0), "J3": (146.4, 114.6, 0),
    "U2": (122.6, 130.75, 0), "C2": (125.6, 126.6, 180), "R6": (113.4, 131.2, 90), "R9": (129.6, 132.4, 90), "R10": (129.6, 129.1, 90), "R7": (133.4, 130.75, 90),
    "D1": (138.4, 130.75, 0), "R8": (138, 125.4, 180), "J4": (144.3, 132.4, 90),
}
REFS = {
    "J1": (103.4, 104.4), "R1": (114, 106.4), "R2": (118, 106.4), "R3": (116, 101.6), "R4": (120, 101.6), "U1": (126, 102.6), "C1": (130.6, 102.6), "J2": (143.6, 107), "R5": (118, 115),
    "J3": (143.6, 117.1), "U2": (122.6, 134.4), "C2": (125.6, 125.1), "R6": (113.4, 133.4), "R9": (129.6, 134.8), "R10": (129.6, 126.8), "R7": (133.4, 133.4), "D1": (138.4, 134.2), "R8": (138, 123.9), "J4": (146.6, 135.8),
}


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _port(net: str, y: float, kind: str) -> tuple:
    return (kind, u(9, y))


def _i2c() -> Sheet:
    return Sheet("I2C_LOCAL: a bus that stays near", parts={
        "R1": Part("Device:R", "2k2", R, u(18, 26), {"1": "3V3", "2": "I2C_SDA"}, text=(2.54, 0)),
        "R2": Part("Device:R", "2k2", R, u(24, 26), {"1": "3V3", "2": "I2C_SCL"}, text=(2.54, 0)),
        "R3": Part("Device:R", "3k3 DNP", R, u(31, 26), {"1": "3V3", "2": "I2C_SDA"}, text=(2.54, 0), dnp=True),
        "R4": Part("Device:R", "3k3 DNP", R, u(39, 26), {"1": "3V3", "2": "I2C_SCL"}, text=(2.54, 0), dnp=True),
        "U1": Part("Sensor_Humidity:SHT31-DIS", "SHT31-DIS", "Sensor_Humidity:Sensirion_DFN-8-1EP_2.5x2.5mm_P0.5mm_EP1.1x1.7mm", u(54, 26),
                   {"1": "I2C_SDA", "2": "GND", "3": "NC", "4": "I2C_SCL", "5": "3V3", "6": "3V3", "7": "GND", "8": "GND", "9": "GND"}, text=(2.54, -8.89)),
        "C1": Part("Device:C", "100n", C, u(66, 26), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "J2": Part("Connector_Generic:Conn_01x04", "I2C test", HEADER.format(4), u(82, 25), {"1": "3V3", "2": "I2C_SDA", "3": "I2C_SCL", "4": "GND"}, text=(2.54, 0), stubs={"4": 7.62}),
    }, rails=RAILS, ports={"I2C_SDA": _port("I2C_SDA", 24, "bidirectional"), "I2C_SCL": _port("I2C_SCL", 28, "input")}, notes=[
        (u(9, 13), "C_BUS_EST = 100 pF on this board: 0.97 k < Rp < 3.54 k at 400 kHz. R1 and R2 are the only pair fitted."),
        (u(9, 15), "R3 and R4: a second pair for experiments, not fitted. With both pairs, Rp = 1.32 k."),
        (u(9, 38), "J2 is a test point, not a port: with 50 pF/m of cable, at 6 m no resistor works."),
    ])


def _uart() -> Sheet:
    return Sheet("UART_TEST: 3.3 V levels, a short cable", parts={
        "R5": Part("Device:R", "33R", R, u(30, 24), {"1": "UART_TX", "2": "TX_OUT"}, 90, text=(-2.54, -3.81)),
        "J3": Part("Connector_Generic:Conn_01x03", "3.3 V ONLY", HEADER.format(3), u(46, 25), {"1": "TX_OUT", "2": "UART_RX", "3": "GND"}, text=(2.54, 0)),
    }, rails=RAILS, ports={"UART_TX": _port("UART_TX", 24, "input"), "UART_RX": _port("UART_RX", 28, "output")}, notes=[
        (u(9, 13), "3.3 V logic. NOT RS-232 (it swings beyond +-5 V) and NOT RS-485: neither plugs in here."),
        (u(9, 15), "R5 damps the edge at its source. It does not turn a UART into a long link."),
    ])


def _bus(step: int, end: bool) -> Sheet:
    p = {
        "U2": Part("Interface_UART:THVD1400D", "THVD1400D", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", u(30, 30),
                   {"1": "BUS_RX", "2": "BUS_DE", "3": "BUS_DE", "4": "BUS_TX", "5": "GND", "6": "RS485_A" if step >= 4 else "NC", "7": "RS485_B" if step >= 4 else "NC", "8": "3V3"}, text=(-10.16, -17.78)),
        "R6": Part("Device:R", "10k", R, u(17, 40), {"1": "BUS_DE", "2": "GND"}, text=(2.54, 0)),
        "C2": Part("Device:C", "100n", C, u(39, 40), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
    }
    notes = [(u(9, 13), "RE and DE together: DE high, it talks; DE low, it listens. R6 keeps it listening while the MCU starts.")]
    if step >= 4:
        dnp = {} if end else {"dnp": True}
        p |= {
            "R7": Part("Device:R", "120R" if end else "120R DNP", R, u(47, 30), {"1": "RS485_A", "2": "RS485_B"}, text=(2.54, 0), **dnp),
            "R9": Part("Device:R", "390R DNP", R, u(55, 24), {"1": "3V3", "2": "RS485_A"}, text=(2.54, 0), dnp=True),
            "R10": Part("Device:R", "390R DNP", R, u(55, 36), {"1": "RS485_B", "2": "GND"}, text=(2.54, 0), dnp=True),
            "D1": Part("Diode:SM712_SOT23", "SM712", "Package_TO_SOT_SMD:SOT-23", u(70, 38), {"1": "RS485_B", "2": "RS485_A", "3": "GND"}, text=(-2.54, -6.35)),
            "R8": Part("Device:R", "100R", R, u(66, 24), {"1": "REF", "2": "GND"}, text=(2.54, 0)),
            "J4": Part("Connector_Generic:Conn_01x03", "RS-485 A B REF", "TerminalBlock_Phoenix:TerminalBlock_Phoenix_PT-1,5-3-3.5-H_1x03_P3.50mm_Horizontal", u(80, 25),
                       {"1": "RS485_A", "2": "RS485_B", "3": "REF"}, text=(-2.54, -6.35)),
        }
        notes += [
            (u(9, 15), "R7 only on the two ends of the cable: two of 120 ohm in parallel are 60. In between, DNP."),
            (u(9, 48), "R9 and R10 DNP: U2 already reads an idle or cut bus as 1 (SLLSF78B, 8.2.1.4). Do not fit them without a worst-case sum."),
            (u(9, 50), "Cable: one twisted pair of 120 ohm for A and B, and a wire for REF. The shield does not replace REF."),
        ]
    return Sheet("RS485_CABLE: a transceiver for the long way", parts=p, rails=RAILS, notes=notes,
                 ports={"BUS_RX": _port("BUS_RX", 22, "output"), "BUS_DE": _port("BUS_DE", 26, "input"), "BUS_TX": _port("BUS_TX", 30, "input")})


def _schematic(name: str, step: int, end: bool) -> tuple[str, dict[str, str]]:
    made = {"I2C_LOCAL": _i2c() if step >= 1 else Sheet("I2C_LOCAL"), "UART_TEST": _uart() if step >= 2 else Sheet("UART_TEST"),
            "RS485_CABLE": _bus(step, end) if step >= 3 else Sheet("RS485_CABLE")}
    root = Sheet("SensorNode_Comms_V9", rails=RAILS)
    root.notes = [(u(9, 13), "One MCU, three links: on the board, to a short header, and to a long cable.")]
    live = {n for n, at in (("I2C_LOCAL", 1), ("UART_TEST", 2), ("RS485_CABLE", 3)) if step >= at}
    nets = {k: (v if k in "12" or any(v in PINS[n] for n in live) else "NC") for k, v in MCU.items()}
    root.parts["J1"] = Part("Connector_Generic:Conn_01x09", "To the MCU", HEADER.format(9), u(16, 30), nets, 180, text=(-3.81, -13.97), stubs={"1": 7.62, "2": 12.7})
    for i, n in enumerate(PINS):
        at = u(44, 18 + 12 * i)
        root.children[n] = Child(f"{n}.kicad_sch", at, (45.72, 22.86 if n == "RS485_CABLE" else 17.78), left=PINS[n] if n in live else {})
        if n in live:
            for k, net in enumerate(PINS[n]):
                y = 18 + 12 * i + 2 * (k + 1)
                root.wires.append([f"{n}.{net}", u(38, y)])
                root.labels.append((net, u(38, y), "left"))
    root.flags = {"3V3": u(28, 42), "GND": u(28, 46)}
    return sheets(name, root, made)


def _state(name, scratch, *, step=4, end=True, board="") -> State:
    main, others = _schematic(name, step, end)
    s = State(sch=main, sheets=others, classes=[NetClass("I2C_LOCAL", 0.25, 0.2), NetClass("UART_LOCAL", 0.25, 0.2), NetClass("RS485_AB", 0.4, 0.25)],
              assign={"/I2C_*": "I2C_LOCAL", "/UART_*": "UART_LOCAL", "/BUS_*": "UART_LOCAL", "/RS485_CABLE/RS485_*": "RS485_AB"})
    if not board:
        return s
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS)
    for text, at in (("I2C", (143.4, 104.4)), ("3.3 V ONLY", (138.6, 117.1)), ("A", (150.4, 132.4)), ("B", (150.4, 128.9)), ("REF", (150.5, 125.4)), ("3V3", (107.2, 107))):
        d.text(text, at, 0.9)
    if board == "routed":
        _route(d)
    s.board = d.done()
    return s


def _route(d: Design) -> None:
    a, b = 131.575, 129.925
    d.track(["U2.6", (125.6, 131.385), (125.79, a), "R9.2"], "RS485_A", 0.4)
    d.track(["U2.7", (125.6, 130.115), (125.79, b), "R10.1"], "RS485_B", 0.4)
    d.track(["R9.2", "R7.1", (136.6, a), "D1.2"], "RS485_A", 0.4)
    d.track(["R10.1", "R7.2", (136.6, b), "D1.1"], "RS485_B", 0.4)
    d.track(["D1.2", (143.6, 131.7), "J4.1"], "RS485_A", 0.4)
    d.track(["D1.1", (143.4, 129.8), "J4.2"], "RS485_B", 0.4)
    d.widths = {"3V3": 0.4, "REF": 0.4}
    d.track(["U1.9", "U1.2", (123.4, 104.75), ("V", "B")], "GND", 0.2)
    d.track(["U1.9", "U1.7", "U1.8", (129.4, 104.25), "C1.2"], "GND", 0.2)
    d.track(["U1.5", "C1.1"], "3V3", 0.25)
    d.track(["U1.6", (127.75, 105.25), (127.75, 105.75)], "3V3", 0.25)
    left = d.route(skip=["GND"], grid=0.125, avoid=lambda x, y, _layer: 127 < x < 143 and 129 < y < 132.5)
    assert not left, left
    lost = d.drop("GND", pads=["C1.2", "C2.2", "R6.2", "R8.2", "R10.2", "U2.5", "D1.3"])
    assert not lost, lost
    d.zone("GND", "F")
    d.zone("GND", "B")
    d.stitch("GND", [(110, 102), (136, 102), (110, 120), (136, 120), (102, 136), (116, 136), (134, 136), (141, 130.75), (132, 111), (118, 124)], 1.5)


STATES = {
    "r0-sheets": lambda n, s: _state(n, s, step=0),
    "r1-i2c": lambda n, s: _state(n, s, step=1),
    "r2-uart": lambda n, s: _state(n, s, step=2),
    "r3-transceiver": lambda n, s: _state(n, s, step=3),
    "r4-cable": lambda n, s: _state(n, s),
    "r5-placed": lambda n, s: _state(n, s, board="placed"),
    "r6-end": lambda n, s: _state(n, s, board="routed"),
    "r7-middle": lambda n, s: _state(n, s, end=False, board="routed"),
}
