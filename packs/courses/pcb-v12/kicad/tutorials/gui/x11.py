"""A small X11 driver for KiCad's own windows: mouse and keys through XTest, pictures through Pillow.

Only the standard library and the X libraries of the KiCad image: nothing is installed.
"""
from __future__ import annotations

import ctypes as c
import os
import time
from typing import NamedTuple

from PIL import Image, ImageGrab

X = c.CDLL("libX11.so.6")
XT = c.CDLL("libXtst.so.6")
XID, PTR, INT, UINT = c.c_ulong, c.c_void_p, c.c_int, c.c_uint


class Attributes(c.Structure):
    _fields_ = [("x", INT), ("y", INT), ("width", INT), ("height", INT), ("border", INT), ("depth", INT), ("visual", PTR),
                ("root", XID), ("class_", INT), ("bit_gravity", INT), ("win_gravity", INT), ("backing", INT), ("planes", XID),
                ("pixel", XID), ("save_under", INT), ("colormap", XID), ("map_installed", INT), ("map_state", INT),
                ("all_events", c.c_long), ("your_events", c.c_long), ("no_propagate", c.c_long), ("override", INT), ("screen", PTR)]


for fn, args, ret in (
    (X.XOpenDisplay, [c.c_char_p], PTR), (X.XDefaultRootWindow, [PTR], XID), (X.XSync, [PTR, INT], INT),
    (X.XStringToKeysym, [c.c_char_p], XID), (X.XKeysymToKeycode, [PTR, XID], c.c_ubyte),
    (X.XQueryTree, [PTR, XID, c.POINTER(XID), c.POINTER(XID), c.POINTER(c.POINTER(XID)), c.POINTER(UINT)], INT),
    (X.XGetWindowAttributes, [PTR, XID, c.POINTER(Attributes)], INT), (X.XFetchName, [PTR, XID, c.POINTER(c.c_char_p)], INT),
    (X.XSetInputFocus, [PTR, XID, INT, XID], INT), (X.XRaiseWindow, [PTR, XID], INT),
    (X.XMoveResizeWindow, [PTR, XID, INT, INT, UINT, UINT], INT), (XT.XTestFakeKeyEvent, [PTR, UINT, INT, XID], INT),
    (X.XQueryPointer, [PTR, XID, *[c.POINTER(XID)] * 2, *[c.POINTER(INT)] * 4, c.POINTER(UINT)], INT),
    (XT.XTestFakeButtonEvent, [PTR, UINT, INT, XID], INT), (XT.XTestFakeMotionEvent, [PTR, INT, INT, INT, XID], INT),
):
    fn.argtypes, fn.restype = args, ret


def _open() -> int:
    for _ in range(100):
        display = X.XOpenDisplay(os.environ["DISPLAY"].encode())
        if display:
            return display
        time.sleep(0.1)
    raise SystemExit("no display")


DISPLAY = _open()
ROOT = X.XDefaultRootWindow(DISPLAY)
#: where the pointer is and when a button went down: the clips draw them (the server shows no cursor)
pointer: tuple[int, int] = (0, 0)
clicked_at = 0.0


class Window(NamedTuple):
    id: int
    name: str
    x: int
    y: int
    w: int
    h: int

    @property
    def box(self) -> tuple[int, int, int, int]:
        return (self.x, self.y, self.x + self.w, self.y + self.h)


def sync(pause: float = 0.05) -> None:
    X.XSync(DISPLAY, 0)
    time.sleep(pause)


def windows() -> list[Window]:
    """The windows on screen, bottom to top."""
    root, parent, kids, n = XID(), XID(), c.POINTER(XID)(), UINT()
    X.XQueryTree(DISPLAY, ROOT, root, parent, kids, n)
    out = []
    for i in range(n.value):
        a = Attributes()
        X.XGetWindowAttributes(DISPLAY, kids[i], a)
        if a.map_state != 2 or a.width < 20:
            continue
        name = c.c_char_p()
        X.XFetchName(DISPLAY, kids[i], name)
        out.append(Window(kids[i], (name.value or b"").decode("utf8", "replace"), a.x, a.y, a.width, a.height))
    return out


def focus(window: int) -> None:
    X.XRaiseWindow(DISPLAY, window)
    X.XSetInputFocus(DISPLAY, window, 1, 0)
    sync(0.2)


def place(window: int, x: int, y: int, w: int, h: int) -> None:
    X.XMoveResizeWindow(DISPLAY, window, x, y, w, h)
    sync(0.5)


def move(x: int, y: int, seconds: float = 0.0) -> None:
    """Move the pointer; with `seconds`, along the way (for the clips)."""
    global pointer
    x0, y0 = pointer
    steps = max(1, round(seconds * 25))
    for i in range(1, steps + 1):
        pointer = (round(x0 + (x - x0) * i / steps), round(y0 + (y - y0) * i / steps))
        XT.XTestFakeMotionEvent(DISPLAY, -1, *pointer, 0)
        sync(seconds / steps if seconds else 0.12)


def click(x: int, y: int, button: int = 1, times: int = 1, seconds: float = 0.0, hold: str = "") -> None:
    global clicked_at
    move(x, y, seconds)
    held = X.XKeysymToKeycode(DISPLAY, X.XStringToKeysym(hold.encode())) if hold else 0
    if held:
        XT.XTestFakeKeyEvent(DISPLAY, held, 1, 0)
    for _ in range(times):
        clicked_at = time.time()
        XT.XTestFakeButtonEvent(DISPLAY, button, 1, 0)
        XT.XTestFakeButtonEvent(DISPLAY, button, 0, 0)
        sync(0.06)
    if held:
        XT.XTestFakeKeyEvent(DISPLAY, held, 0, 0)
    sync(0.35)


def where() -> tuple[int, int]:
    """Where the pointer really is: KiCad moves it when it centres the view."""
    global pointer
    a, b, m = XID(), XID(), UINT()
    x, y, wx, wy = INT(), INT(), INT(), INT()
    X.XQueryPointer(DISPLAY, ROOT, a, b, x, y, wx, wy, m)
    pointer = (x.value, y.value)
    return pointer


def wheel(x: int, y: int, clicks: int) -> None:
    """Zoom in (positive) or out at a point."""
    move(x, y)
    for _ in range(abs(clicks)):
        XT.XTestFakeButtonEvent(DISPLAY, 4 if clicks > 0 else 5, 1, 0)
        XT.XTestFakeButtonEvent(DISPLAY, 4 if clicks > 0 else 5, 0, 0)
        sync(0.15)
    sync(0.8)


def key(combo: str) -> None:
    """"Control+Home", "e", "Return"."""
    codes = [X.XKeysymToKeycode(DISPLAY, X.XStringToKeysym(k.encode())) for k in combo.replace("Control+", "Control_L+").split("+")]
    for code in codes:
        XT.XTestFakeKeyEvent(DISPLAY, code, 1, 0)
    for code in reversed(codes):
        XT.XTestFakeKeyEvent(DISPLAY, code, 0, 0)
    sync(0.12)


KEYSYM = {".": "period", " ": "space", "-": "minus", "/": "slash", ",": "comma", "_": "Shift_L+minus", "+": "Shift_L+equal"}


def write(text: str, pause: float = 0.05) -> None:
    for ch in text:
        key(KEYSYM.get(ch) or (f"Shift_L+{ch.lower()}" if ch.isupper() else ch))
        time.sleep(pause)


def grab(box: tuple[int, int, int, int] | None = None) -> Image.Image:
    im = ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")
    return im.crop(box) if box else im
