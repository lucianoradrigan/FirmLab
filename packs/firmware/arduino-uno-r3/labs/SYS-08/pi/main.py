# SYS-08: the arm that draws, from a Raspberry Pi 5. The same orders as the Uno's program: you ask for
# a place in millimetres and the program works out four angles for the servos of a PCA9685.
#
# Wiring: SDA GPIO2 (pin 3), SCL GPIO3 (pin 5), the PCA9685's VCC to 3V3 (never 5 V: its pull-ups go to
#   the Pi's pins), GND in common. The servos have their OWN 5 V supply at V+, with a switch that cuts it.
# Before you power it: nothing and nobody within the arm's reach (21 cm).
# Orders in the console: punto 120 0 60 (x y z in mm) - dibuja - casa
import math
import sys
import time

from smbus2 import SMBus

PCA, MODE1, LED0, PRE_SCALE = 0x40, 0x00, 0x06, 0xFE
L0, L1, L2, L3 = 60, 80, 80, 50  # base, upper arm, forearm and tool, mm
PITCH = -90  # the tool points down
LIMITS = [(-90, 90), (0, 180), (-150, 0), (-90, 90)]
ZERO = [90, 0, 180, 90]  # the servo's angle when the joint is at 0

at = (120.0, 0.0, 60.0)


def pca_begin(bus):
    pre = round(25e6 / (4096 * 50)) - 1  # 25 MHz / (4096 x 50 Hz) - 1 = 121
    bus.write_byte_data(PCA, MODE1, 0x10)  # asleep: only then it takes the prescaler
    bus.write_byte_data(PCA, PRE_SCALE, pre)
    bus.write_byte_data(PCA, MODE1, 0x20)  # awake, and the registers move on by themselves
    time.sleep(0.0005)  # the oscillator asks for 500 us
    got = bus.read_byte_data(PCA, PRE_SCALE)
    print(f"PCA9685: preescalador {got}, {25e6 / (4096 * (got + 1)):.2f} Hz")


def send(bus, q):
    """The four angles in one transaction: 16 bytes from LED0."""
    data = []
    for angle, zero in zip(q, ZERO):
        us = 500 + (angle + zero) * 2000 / 180  # 0 to 180 degrees = 500 to 2500 us
        off = round(us * 4096 * 50.03 / 1e6)
        data += [0, 0, off & 0xFF, off >> 8]
    bus.write_i2c_block_data(PCA, LED0, data)


def inverse(x, y, z):
    """The four angles, elbow up; or None and the reason."""
    r = math.hypot(x, y)
    wr = r - L3 * math.cos(math.radians(PITCH))
    wz = z - L0 - L3 * math.sin(math.radians(PITCH))
    d = math.hypot(wr, wz)
    if d > L1 + L2:
        return None, "muy lejos"
    cos_e = max(-1.0, min(1.0, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)))
    e = -math.acos(cos_e)
    s = math.atan2(wz, wr) - math.atan2(L2 * math.sin(e), L1 + L2 * cos_e)
    q = [math.degrees(math.atan2(y, x)), math.degrees(s), math.degrees(e)]
    q.append(PITCH - q[1] - q[2])
    for i, (angle, (low, high)) in enumerate(zip(q, LIMITS)):
        if not low <= angle <= high:
            return None, f"limite del eje {i}"
    return q, ""


def go(bus, x, y, z, mm_per_s=100):
    """In a straight line, with a soft start and end: one more point of the path every 20 ms."""
    global at
    q, why = inverse(x, y, z)
    if q is None:
        print(f"inalcanzable: {why}")
        return None
    n = max(10, int(math.dist(at, (x, y, z)) / mm_per_s * 50))
    start = at
    due = time.monotonic()
    for i in range(1, n + 1):
        u = (1 - math.cos(math.pi * i / n)) / 2
        q, why = inverse(*(a + (b - a) * u for a, b in zip(start, (x, y, z))))
        if q is None:
            print(f"inalcanzable: {why}")
            return None
        send(bus, q)
        due += 0.02  # from a fixed start: Linux's delays do not add up
        time.sleep(max(0, due - time.monotonic()))
    at = (x, y, z)
    return q


def order(bus, line):
    word, *rest = line.split()
    if word == "punto":
        try:
            x, y, z = (float(v) for v in rest)
        except ValueError:
            print("punto pide tres numeros: punto 120 0 60")
            return
        q = go(bus, x, y, z)
        if q:
            print("angulos: " + " ".join(f"{angle:.1f}" for angle in q))
    elif word == "dibuja":
        if all(go(bus, x, y, 40, v) for x, y, v in [(110, -30, 100), (150, -30, 60), (150, 30, 60), (110, 30, 60), (110, -30, 60)]):
            print("cuadro listo")
    elif word == "casa":
        if go(bus, 120, 0, 60):
            print("en casa")
    else:
        print("orden desconocida")


with SMBus(1) as bus:
    print("SYS-08 brazo: despeja la mesa")
    pca_begin(bus)
    send(bus, inverse(*at)[0])
    time.sleep(0.8)
    print("en casa")
    for line in sys.stdin:
        if line.strip():
            order(bus, line)
