"""Opens a tutorial's state in the real KiCad 10 and takes its pictures (run.sh, no network).

A tutorial's shots.py gets an App and calls snap(): each picture is KiCad's own window, from the
state that ERC and DRC checked. Nothing is painted over it; the clips add only the pointer, which
the virtual screen does not show.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

import x11
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
OUT = Path(os.environ.get("SHOTS_OUT", "/out"))
STATES = Path(os.environ.get("STATES_DIR", "/states"))
WORK = Path("/tmp/kicad/work")
CONFIG = Path("/tmp/kicad/config")
#: F.Cu, B.Cu, both silkscreens and Edge.Cuts: what a routing step talks about
LAYERS = "00000000_00000000_00000000_020000a5"
#: The window: small enough for its text to be read in the page's column.
SIZE = (1240, 800)
# Board Setup's pages, by the position of their name in the tree (KiCad 10, its default size).
SETUP_PAGES = {name: 12 + 21 * i for i, name in enumerate((
    "Board Stackup", "Board Editor Layers", "Physical Stackup", "Board Finish", "Solder Mask/Paste", "Zone Hatch Offsets",
    "Text & Graphics", "Defaults", "Formatting", "Text Variables", "Design Rules", "Constraints", "Pre-defined Sizes",
    "Teardrops", "Length-tuning Patterns", "Tuning Profiles", "Net Classes", "Component Classes", "Custom Rules",
    "Violation Severity", "Board Data", "Embedded Files"))}


# The menu bar: where each title is, and how far down each entry a tutorial opens.
MENUS = {
    "eeschema": {"File": 18, "Edit": 59, "View": 103, "Place": 153, "Inspect": 210, "Tools": 266},
    "pcbnew": {"File": 18, "Edit": 59, "View": 103, "Place": 153, "Route": 205, "Inspect": 264, "Tools": 320},
}
ENTRIES = {
    "eeschema": {"Place Hierarchical Labels": 313, "Draw Hierarchical Sheets": 338, "Sync All Sheet Pins...": 388, "Electrical Rules Checker": 64,
                 "Symbol Editor": 114, "Annotate Schematic...": 268, "Assign Footprints...": 318, "Generate Bill of Materials...": 343},
    "pcbnew": {"Board Setup...": 316, "Page Settings...": 342, "Plot...": 392, "Fill All Zones": 417, "3D Viewer": 88, "Draw Filled Zones": 87, "Draw Rule Areas": 112,
               "Add Board Characteristics": 490, "Add Stackup Table": 515, "Route Single Track": 64, "Route Differential Pair": 89,
               "Tune Length of a Single Track": 114, "Tune Skew of a Differential Pair": 164, "Show Board Statistics": 38, "Design Rules Checker": 88,
               "Clearance Resolution": 189, "Calculator Tools": 88, "Footprint Editor": 140, "Zone Manager...": 215},
}


class App:
    """One KiCad editor on one state."""

    def __init__(self, exe: str, state: str, suffix: str, *, layers: str = LAYERS, active: int = 0, size: tuple[int, int] = SIZE,
                 files: list[str] | None = None, project: str = "") -> None:
        """state: a folder of the tutorial, or "tutorial/state" when the run has them all. project: another name for its files."""
        source, state = state, Path(state).name
        shutil.rmtree(WORK, ignore_errors=True)
        shutil.copytree(STATES / source, WORK)
        if project:
            for f in [f for f in WORK.rglob("*") if f.is_file()]:
                f.write_text(f.read_text().replace(state, project))
                f.rename(f.with_name(f.name.replace(state, project)))
            state = project
        shutil.rmtree(CONFIG, ignore_errors=True)
        shutil.copytree(HERE / "config", CONFIG)
        os.environ["KICAD_CONFIG_HOME"] = str(CONFIG)
        if suffix == "kicad_pcb":
            (WORK / f"{state}.kicad_prl").write_text(json.dumps({
                "board": {"visible_layers": layers, "active_layer": active, "active_layer_preset": ""},
                "meta": {"filename": f"{state}.kicad_prl", "version": 5}}))
        x11.move(1580, 980)  # off the window: a tooltip would be a surprise too
        self.exe = exe
        self.process = subprocess.Popen([exe, *(str(WORK / f) for f in files or [f"{state}.{suffix}"])], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        deadline = time.time() + 60
        while time.time() < deadline and not any(w.w * w.h > 400_000 for w in x11.windows()):
            time.sleep(0.3)
        time.sleep(4)
        self.main = max(x11.windows(), key=lambda w: w.w * w.h)
        self.size = size
        x11.place(self.main.id, 0, 0, *size)
        time.sleep(1.5)
        x11.focus(self.main.id)
        extra = [w for w in x11.windows() if w.id != self.main.id and w.w > 150]
        if extra:  # a welcome or a warning would end up in every picture
            x11.grab().save(OUT / "unexpected.png")
            raise SystemExit(f"KiCad opened something else on start: {extra} (see unexpected.png)")
        self._recording: threading.Event | None = None

    def dialog(self, seconds: float = 20) -> x11.Window:
        """The dialog that just opened, once it is there and painted."""
        deadline = time.time() + seconds
        while time.time() < deadline:
            found = [w for w in x11.windows() if w.id != self.main.id and w.w > 150 and w.h > 90]
            if found:
                time.sleep(1)
                return [w for w in x11.windows() if w.id != self.main.id and w.w > 150 and w.h > 90][-1]
            time.sleep(0.2)
        x11.grab().save(OUT / "unexpected.png")
        raise SystemExit(f"no dialog opened: {x11.windows()} (see unexpected.png)")

    def editor(self, exe: str, y: int) -> None:
        """From the project manager, open one of its editors: only so do the schematic and the board talk to each other."""
        before = {w.id for w in x11.windows()}
        x11.click(322, y)
        deadline = time.time() + 40
        while time.time() < deadline and not any(w.id not in before and w.w * w.h > 400_000 for w in x11.windows()):
            time.sleep(0.3)
        time.sleep(4)
        self.main = max((w for w in x11.windows() if w.id not in before), key=lambda w: w.w * w.h)
        self.exe = exe
        x11.place(self.main.id, 0, 0, *self.size)
        time.sleep(1.5)
        x11.focus(self.main.id)

    def menu(self, title: str, entry: str = "", seconds: float = 0.0) -> None:
        """Open a menu, and choose one of its entries."""
        x11.click(MENUS[self.exe][title], 13, seconds=seconds)
        time.sleep(0.8)
        if entry:
            x11.click(MENUS[self.exe][title] + 60, ENTRIES[self.exe][entry], seconds=seconds)

    def sheet(self, row: int) -> None:
        """A sheet of the Schematic Hierarchy panel, by its row (0 is the root)."""
        # The panel hangs from half the height of the window.
        x11.click(115, 367 + round((self.size[1] - 800) * 0.525) + 23 * row, times=2)
        time.sleep(1.5)
        x11.move(770, 700)
        x11.key("Home")
        time.sleep(1.2)

    def resize(self, w: x11.Window, width: int, height: int, x: int = 60, y: int = 20) -> x11.Window:
        x11.place(w.id, x, y, width, height)
        time.sleep(0.6)
        x11.focus(w.id)
        # A dialog has a least size of its own: what it really got.
        return next(v for v in x11.windows() if v.id == w.id)

    def snap(self, name: str, window: x11.Window | None = None, box: tuple[int, int, int, int] | None = None) -> None:
        time.sleep(0.4)
        OUT.mkdir(parents=True, exist_ok=True)
        x11.grab(box or (window.box if window else (0, 0, *self.size))).save(OUT / f"{name}.png")
        print("shot", name)

    def board_setup(self, page: str, width: int = 1000, height: int = 640) -> x11.Window:
        """File > Board Setup…, from its button, open at one page."""
        x11.click(124, 43)
        w = self.resize(self.dialog(), width, height)
        x11.click(w.x + 85, w.y + SETUP_PAGES[page])
        time.sleep(1)
        return w

    def drc(self, name: str, parity: bool = True) -> None:
        """The Design Rules Checker, run, in its own window. Parity needs the board opened from the project manager."""
        self.menu("Inspect", "Design Rules Checker")
        w = self.resize(self.dialog(), 890, 515, 175, 140)
        self.raised(w)
        if parity:
            x11.click(w.x + 435, w.y + 25)
            time.sleep(0.5)
        x11.click(w.x + w.w - 63, w.y + w.h - 45)
        time.sleep(9)
        self.raised(w).save(OUT / f"{name}.png")
        print("shot", name)

    def raised(self, w: x11.Window) -> Image.Image:
        """The picture of a dialog that is really above the board: the editor comes to the front when it redraws."""
        for _ in range(15):
            x11.focus(w.id)
            time.sleep(1)
            v = next(v for v in x11.windows() if v.id == w.id)
            im = x11.grab(v.box)
            if all(min(im.getpixel((x, y))) > 225 for x, y in ((4, 4), (4, v.h - 6), (v.w // 2, v.h - 6), (v.w // 2, 20))):
                return im
        raise RuntimeError(f"{w} stays behind the editor")

    # ------------------------------------------------------------ the board on screen
    def fit(self, outline: tuple[float, float, float, float]) -> None:
        """Zoom to the objects, and find Edge.Cuts on screen: that gives millimetres to pixels."""
        self.outline = outline
        x11.focus(self.main.id)
        x11.move(self.size[0] // 2 - 100, self.size[1] // 2)
        x11.key("Home")
        time.sleep(1.2)
        left, top = 45, 105
        im = x11.grab((left, top, self.size[0] - 285, self.size[1] - 65))
        px = im.load()
        assert px is not None
        xs, ys = [], []
        for y in range(im.height):
            row = [x for x in range(im.width) if all(abs(a - b) < 6 for a, b in zip(px[x, y], (208, 210, 205)))]
            if len(row) > 150:
                ys.append(y)
                xs += [row[0], row[-1]]
        self.screen = (min(xs) + left, min(ys) + top, max(xs) + left, max(ys) + top)

    def at(self, x: float, y: float) -> tuple[int, int]:
        s, o = self.screen, self.outline
        return (round(s[0] + (x - o[0]) * (s[2] - s[0]) / (o[2] - o[0])), round(s[1] + (y - o[1]) * (s[3] - s[1]) / (o[3] - o[1])))

    def zoom_to(self, x: float, y: float, clicks: int) -> tuple[int, int]:
        """Zoom in at a point of the board. KiCad centres it: returns where it is now."""
        x11.wheel(*self.at(x, y), clicks)
        return x11.where()

    # ------------------------------------------------------------ clips
    def record(self, name: str, fps: int = 10) -> None:
        """Frames of the window from now until stop(): encoded later by ffmpeg."""
        folder = OUT / f"{name}.frames"
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        self._recording = threading.Event()
        stop = self._recording

        def loop() -> None:
            start, n = time.time(), 0
            while not stop.is_set():
                im = x11.grab((0, 0, *self.size))
                draw_pointer(im)
                im.save(folder / f"{n:04d}.png", compress_level=1)
                n += 1
                time.sleep(max(0, start + n / fps - time.time()))
            (folder / "fps").write_text(f"{n / (time.time() - start):.4f}")

        self._thread = threading.Thread(target=loop)
        self._thread.start()

    def stop(self) -> None:
        if self._recording:
            self._recording.set()
            self._thread.join()
            self._recording = None

    def close(self) -> None:
        self.stop()
        self.process.kill()
        self.process.wait()
        time.sleep(0.5)


def draw_pointer(im: Image.Image) -> None:
    x, y = x11.pointer
    d = ImageDraw.Draw(im)
    if time.time() - x11.clicked_at < 0.5:
        d.ellipse((x - 20, y - 20, x + 20, y + 20), outline=(255, 176, 32), width=5)
    arrow = [(0, 0), (0, 21), (5, 16), (9, 25), (13, 23), (9, 15), (16, 15)]
    d.polygon([(x + a, y + b) for a, b in arrow], fill=(255, 255, 255), outline=(0, 0, 0))


if __name__ == "__main__":
    import importlib.util

    path = Path(sys.argv[1])
    spec = importlib.util.spec_from_file_location("shots", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    wanted = sys.argv[2:]
    for shot in module.SHOTS:
        if not wanted or shot.__name__ in wanted:
            shot()
