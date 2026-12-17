"""Board kits, checked on the server: the same rules as packages/pack-schema/src/kit.ts.

A kit comes from the outside (a teacher's upload), so the API checks it again whatever the web
wizard said. packages/pack-schema/fixtures/kit-cases.json runs on both sides (tests/test_boards.py)
so the two keep giving the same verdict, issue code by issue code.
"""
from __future__ import annotations

import csv
import io
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

MIN_IMAGE_PX = 1200
IMAGE_BYTES = 10 * 1024 * 1024
MODEL_BYTES = 20 * 1024 * 1024
DOCUMENT_BYTES = 20 * 1024 * 1024
KIT_BYTES = 64 * 1024 * 1024
MAX_FILES = 40
MAX_PINS = 400

IMAGE_EXT = ("png", "jpg", "jpeg", "svg")
MODEL_EXT = ("glb", "step", "stp", "wrl")
DOCUMENT_EXT = ("pdf", "png", "jpg", "jpeg", "svg", "txt", "md")
RESERVED_IDS = ("new", "template", "_template")
PIN_TYPES = ("io", "power", "gnd", "nc", "reset", "boot")
REQUIRED_COLUMNS = ("header", "position", "label", "mcu_pin", "type")

ID = re.compile(r"^[a-z0-9][a-z0-9-]{1,47}$")
HEADER_ID = re.compile(r"^[A-Za-z0-9_-]+$")
PIN = re.compile(r"^[A-Z][A-Z0-9_]*$")
PATH = re.compile(r"^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*$")
URL = re.compile(r"^https?://[^\s]+$")


@dataclass
class Issue:
    step: str
    code: str
    field: str
    message: str
    line: int | None = None
    params: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        out = {"step": self.step, "code": self.code, "field": self.field, "message": self.message, "params": self.params}
        if self.line is not None:
            out["line"] = self.line
        return out


@dataclass
class Report:
    issues: list[Issue]
    kit: dict | None
    pins: list[dict]
    level: str | None
    next: list[str]


_STEPS = ((r"^(headers|pins)", "pins"), (r"^onboard", "onboard"), (r"^(images|model|anchors|dimensions)", "visuals"),
          (r"^documents", "documents"), (r"^(toolchains|emulator)", "firmware"))


def step_of(field_name: str) -> str:
    return next((s for pattern, s in _STEPS if re.match(pattern, field_name)), "basics")


def load_mcus(root: Path) -> dict[str, dict]:
    """Every MCU pack in packs/mcus (mcu.json)."""
    return {p.parent.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted(root.glob("*/mcu.json"))}


def _ext(path: str) -> str:
    return path.lower().rsplit(".", 1)[-1] if "." in path else ""


# ------------------------------------------------------------------ board.json shape
class _Shape:
    """A small structural check of board.json: what zod's BoardKitSchema rejects, as "schema"."""

    def __init__(self) -> None:
        self.errors: list[tuple[str, str]] = []

    def bad(self, at: str, why: str) -> None:
        self.errors.append((at, why))

    def text(self, obj: dict, key: str, at: str, required: bool = True, pattern: re.Pattern | None = None) -> None:
        v = obj.get(key)
        if v is None:
            if required:
                self.bad(f"{at}{key}", "required")
            return
        if not isinstance(v, str) or not v.strip():
            self.bad(f"{at}{key}", "expected a non-empty string")
        elif pattern and not pattern.match(v):
            self.bad(f"{at}{key}", "invalid format")

    def number(self, obj: dict, key: str, at: str, positive: bool = True, required: bool = True) -> None:
        v = obj.get(key)
        if v is None:
            if required:
                self.bad(f"{at}{key}", "required")
            return
        if isinstance(v, bool) or not isinstance(v, (int, float)) or (positive and v <= 0):
            self.bad(f"{at}{key}", "expected a positive number" if positive else "expected a number")

    def enum(self, obj: dict, key: str, at: str, values: tuple, required: bool = True) -> None:
        v = obj.get(key)
        if v is None:
            if required:
                self.bad(f"{at}{key}", "required")
        elif v not in values:
            self.bad(f"{at}{key}", f"expected one of {', '.join(map(str, values))}")

    def only(self, obj: dict, keys: set, at: str) -> None:
        for k in obj:
            if k not in keys:
                self.bad(f"{at}{k}", "unknown key")

    def obj(self, v, at: str) -> dict | None:
        if not isinstance(v, dict):
            self.bad(at.rstrip("."), "expected an object")
            return None
        return v

    def file_ref(self, v, at: str, extra: frozenset[str] | set[str] = frozenset()) -> None:
        ref = self.obj(v, at)
        if ref is None:
            return
        self.only(ref, {"file", "license"} | set(extra), at)
        self.text(ref, "file", at, pattern=PATH)
        self.text(ref, "license", at)


def _check_shape(b) -> list[tuple[str, str]]:
    s = _Shape()
    if not isinstance(b, dict):
        return [("board.json", "expected an object")]
    s.only(b, {"$schema", "kit", "id", "name", "vendor", "revision", "type", "mcu", "description", "dimensions", "license",
               "authors", "headers", "onboard", "images", "model", "anchors", "documents", "toolchains", "emulator"}, "")
    if b.get("kit") != 1:
        s.bad("kit", "expected 1")
    s.text(b, "id", "", pattern=ID)
    for key in ("name", "vendor", "revision", "mcu", "description", "license"):
        s.text(b, key, "")
    s.enum(b, "type", "", ("devboard", "custom"))
    dims = s.obj(b.get("dimensions"), "dimensions.")
    if dims is not None:
        s.only(dims, {"width", "height"}, "dimensions.")
        s.number(dims, "width", "dimensions.")
        s.number(dims, "height", "dimensions.")
    authors = b.get("authors")
    if authors is not None:
        if not isinstance(authors, list):
            s.bad("authors", "expected a list")
        else:
            for i, a in enumerate(authors):
                if not isinstance(a, str) or "@" in a:
                    s.bad(f"authors.{i}", "names only, no e-mail addresses")
    headers = b.get("headers")
    if not isinstance(headers, list) or not headers:
        s.bad("headers", "expected at least one header")
    else:
        for i, h in enumerate(headers):
            at = f"headers.{i}."
            if s.obj(h, at) is None:
                continue
            s.only(h, {"id", "rows", "pitch_mm", "side", "position"}, at)
            s.text(h, "id", at, pattern=HEADER_ID)
            s.enum(h, "rows", at, (1, 2))
            s.number(h, "pitch_mm", at)
            s.enum(h, "side", at, ("left", "right", "top", "bottom"))
            pos = s.obj(h.get("position"), at + "position.")
            if pos is not None:
                s.number(pos, "x", at + "position.", positive=False)
                s.number(pos, "y", at + "position.", positive=False)
    onboard = b.get("onboard", [])
    if not isinstance(onboard, list):
        s.bad("onboard", "expected a list")
    else:
        for i, o in enumerate(onboard):
            at = f"onboard.{i}."
            if s.obj(o, at) is None:
                continue
            kind = o.get("kind")
            if kind == "led":
                s.only(o, {"kind", "label", "pin", "active", "color", "protocol"}, at)
                s.text(o, "pin", at, pattern=PIN)
                s.enum(o, "active", at, ("high", "low"))
            elif kind == "button":
                s.only(o, {"kind", "label", "pin", "pull", "active"}, at)
                s.text(o, "pin", at, pattern=PIN)
                s.enum(o, "pull", at, ("up", "down", "none"))
                s.enum(o, "active", at, ("high", "low"))
            elif kind == "console":
                s.only(o, {"kind", "peripheral", "tx", "rx", "via"}, at)
                for key in ("peripheral", "tx", "rx"):
                    s.text(o, key, at, pattern=PIN)
                s.enum(o, "via", at, ("usb-uart", "native-usb", "header"))
            elif kind == "crystal":
                s.only(o, {"kind", "frequency_hz", "pins"}, at)
                s.number(o, "frequency_hz", at)
            elif kind == "sensor":
                s.only(o, {"kind", "name", "bus", "pins", "address"}, at)
                s.text(o, "name", at)
                s.enum(o, "bus", at, ("i2c", "spi", "uart", "analog", "gpio"))
                if not isinstance(o.get("pins"), list) or not o["pins"]:
                    s.bad(at + "pins", "expected at least one pin")
            else:
                s.bad(at + "kind", "expected led, button, console, crystal or sensor")
            for j, pin in enumerate(o.get("pins") or []):
                if not isinstance(pin, str) or not PIN.match(pin):
                    s.bad(f"{at}pins.{j}", "invalid format")
    images = s.obj(b.get("images"), "images.")
    if images is not None:
        s.only(images, {"top", "bottom"}, "images.")
        s.file_ref(images.get("top"), "images.top.")
        if images.get("bottom") is not None:
            s.file_ref(images["bottom"], "images.bottom.")
    if b.get("model") is not None:
        s.file_ref(b["model"], "model.", extra={"frame", "lite"})
        if isinstance(b["model"], dict) and "frame" in b["model"]:
            s.enum(b["model"], "frame", "model.", ("board", "fit"), required=False)
        # Etapa 20.7: a light version of the model, for the basic 3D quality (the web's kit.ts).
        if isinstance(b["model"], dict) and "lite" in b["model"]:
            s.text(b["model"], "lite", "model.", pattern=PATH)
    for i, d in enumerate(b.get("documents") or []):
        at = f"documents.{i}."
        if s.obj(d, at) is None:
            continue
        s.only(d, {"title", "kind", "url", "file", "license", "redistributable"}, at)
        s.text(d, "title", at)
        s.text(d, "license", at)
        s.enum(d, "kind", at, ("datasheet", "schematic", "manual", "other"))
        s.text(d, "url", at, required=False, pattern=URL)
        s.text(d, "file", at, required=False, pattern=PATH)
        if "redistributable" in d and not isinstance(d["redistributable"], bool):
            s.bad(at + "redistributable", "expected true or false")
    for i, t in enumerate(b.get("toolchains") or []):
        at = f"toolchains.{i}."
        if s.obj(t, at) is None:
            continue
        kind = t.get("kind")
        if kind == "pio-arduino":
            s.text(t, "board", at)
        elif kind == "esp-idf":
            s.text(t, "target", at)
        elif kind != "stm32-hal":
            s.bad(at + "kind", "expected pio-arduino, esp-idf or stm32-hal")
    emu = b.get("emulator")
    if emu is not None and s.obj(emu, "emulator.") is not None:
        s.only(emu, {"engine", "machine", "console", "peripherals"}, "emulator.")
        s.text(emu, "engine", "emulator.")
        s.text(emu, "console", "emulator.")
        per = emu.get("peripherals")
        if not isinstance(per, dict) or any(v not in ("ok", "partial", "blocks", "missing") for v in per.values()):
            s.bad("emulator.peripherals", "expected ok, partial, blocks or missing per peripheral")
    return s.errors


def _defaults(b: dict) -> dict:
    kit = dict(b)
    kit.setdefault("onboard", [])
    kit.setdefault("toolchains", [])
    kit["documents"] = [{**d, "redistributable": d.get("redistributable", False)} for d in kit.get("documents") or []]
    return kit


# ------------------------------------------------------------------ the checks
def validate(board, pins_csv: str, files: dict[str, dict], mcus: dict[str, dict], taken: set[str] | None = None) -> Report:
    issues: list[Issue] = []

    def add(code: str, field_name: str, message: str, line: int | None = None, step: str | None = None, **params) -> None:
        issues.append(Issue(step or step_of(field_name), code, field_name, message, line, params))

    shape = _check_shape(board)
    for at, why in shape:
        add("schema", at, f"{at}: {why}", detail=why)
    kit = _defaults(board) if not shape else None
    mcu = mcus.get(kit["mcu"]) if kit else None
    if kit:
        if kit["id"] in RESERVED_IDS or kit["id"] in (taken or set()):
            add("id-taken", "id", f'The id "{kit["id"]}" is already taken', id=kit["id"])
        if mcu is None:
            add("unknown-mcu", "mcu", f'No MCU pack "{kit["mcu"]}"', mcu=kit["mcu"], known=", ".join(mcus))
        ids = [h["id"] for h in kit["headers"]]
        for i, hid in enumerate(ids):
            if ids.index(hid) != i:
                add("duplicate-header", f"headers.{i}.id", f"Header {hid} is declared twice", header=hid)

    pins = _check_pins(pins_csv, kit, mcu, add)
    if kit:
        _check_onboard(kit, mcu, add)
        _check_files(kit, files, add)
        _check_firmware(kit, mcu, add)
    level, nxt = level_of(kit, mcu) if kit and not issues else (None, [])
    return Report(issues, kit, pins, level, nxt)


def _check_pins(text: str, kit, mcu, add) -> list[dict]:
    first = text.split("\n", 1)[0]
    delimiter = ";" if ";" in first and "," not in first else ","
    rows = [r for r in csv.reader(io.StringIO(text), delimiter=delimiter) if any(c.strip() for c in r)]
    head = [c.strip().lower() for c in rows[0]] if rows else []
    missing = [c for c in REQUIRED_COLUMNS if c not in head]
    if not rows or missing:
        add("csv-columns", "pins", f"pins.csv needs the columns {', '.join(REQUIRED_COLUMNS)}", line=1,
            columns=", ".join(missing or REQUIRED_COLUMNS))
        return []
    if len(rows) - 1 > MAX_PINS:
        add("csv-too-long", "pins", f"pins.csv has more than {MAX_PINS} pins", max=MAX_PINS)
    known = {p["name"] for p in mcu["pins"]} if mcu else set()
    headers = {h["id"] for h in kit["headers"]} if kit else set()

    def col(row: list[str], name: str) -> str:
        return row[head.index(name)].strip() if name in head and head.index(name) < len(row) else ""

    pins: list[dict] = []
    seen: dict[str, int] = {}
    for i, row in enumerate(rows[1:]):
        line = i + 2
        header, position_text = col(row, "header"), col(row, "position")
        kind, mcu_pin, label = col(row, "type").lower(), col(row, "mcu_pin").upper(), col(row, "label")

        def bad(code: str, field_name: str, message: str, **params) -> None:
            add(code, field_name, f"pins.csv line {line}: {message}", line=line, step="pins", line_no=line, **params)

        if kit and header not in headers:
            bad("pin-unknown-header", "header", f'header "{header}" is not declared in board.json', header=header)
        position = int(position_text) if position_text.isdigit() else 0
        if position < 1:
            bad("pin-position", "position", f'position must be a whole number from 1, not "{position_text}"', value=position_text)
        if not label:
            bad("pin-label", "label", "the label is empty")
        if kind not in PIN_TYPES:
            bad("pin-type", "type", f'type "{kind}" is not one of {", ".join(PIN_TYPES)}', value=kind)
        if kind == "io" and not mcu_pin:
            bad("pin-io-unmapped", "mcu_pin", "an io pin needs its MCU pin (mcu_pin)")
        if mcu_pin and mcu and mcu_pin not in known:
            bad("pin-unknown-mcu-pin", "mcu_pin", f"{mcu_pin} is not a pin of the {mcu['name']}", pin=mcu_pin, mcu=mcu["name"])
        key = f"{header}#{position}"
        if key in seen:
            bad("pin-duplicate", "position", f"{header} pin {position} is already on line {seen[key]}", header=header,
                position=position, other=seen[key])
        else:
            seen[key] = line
        voltage_text = col(row, "voltage")
        voltage = None
        if voltage_text:
            try:
                voltage = float(voltage_text.replace(",", "."))
            except ValueError:
                bad("pin-voltage", "voltage", f'voltage "{voltage_text}" is not a number', value=voltage_text)
        pin = {"header": header, "position": position, "label": label, "type": kind if kind in PIN_TYPES else "nc", "line": line}
        if mcu_pin:
            pin["mcuPin"] = mcu_pin
        if voltage is not None:
            pin["voltage"] = voltage
        if col(row, "notes"):
            pin["notes"] = col(row, "notes")
        pins.append(pin)
    for i, h in enumerate(kit["headers"] if kit else []):
        own = [p for p in pins if p["header"] == h["id"]]
        if not own:
            add("header-empty", f"headers.{i}", f"Header {h['id']} has no pins in pins.csv", step="pins", header=h["id"])
        elif not any(p["position"] == 1 for p in own):
            add("header-no-pin-1", f"headers.{i}", f"Header {h['id']} has no pin 1", step="pins", header=h["id"])
    return pins


def _check_onboard(kit: dict, mcu, add) -> None:
    known = {p["name"] for p in mcu["pins"]} if mcu else set()

    def check(pin: str, field_name: str) -> None:
        if mcu and pin not in known:
            add("onboard-unknown-pin", field_name, f"{field_name}: {pin} is not a pin of the {mcu['name']}", pin=pin, mcu=mcu["name"])

    for i, item in enumerate(kit["onboard"]):
        at = f"onboard.{i}"
        if item["kind"] in ("led", "button"):
            check(item["pin"], f"{at}.pin")
        if item["kind"] == "console":
            check(item["tx"], f"{at}.tx")
            check(item["rx"], f"{at}.rx")
            if mcu and not any(p["instance"] == item["peripheral"] for p in mcu["peripherals"]):
                add("onboard-unknown-peripheral", f"{at}.peripheral", f"{at}.peripheral: the {mcu['name']} has no {item['peripheral']}",
                    peripheral=item["peripheral"], mcu=mcu["name"])
        if item["kind"] in ("sensor", "crystal"):
            for j, pin in enumerate(item.get("pins") or []):
                check(pin, f"{at}.pins.{j}")


def _check_files(kit: dict, files: dict[str, dict], add) -> None:
    def need(path: str, field_name: str, allowed: tuple, max_bytes: int):
        if _ext(path) not in allowed:
            add("file-type", field_name, f"{field_name}: {path} must be {', '.join(allowed)}", file=path, allowed=", ".join(allowed))
            return None
        f = files.get(path)
        if f is None:
            add("file-missing", field_name, f"{field_name}: the kit has no file {path}", file=path)
            return None
        if f["size"] > max_bytes:
            add("file-too-large", field_name, f"{field_name}: {path} is larger than {max_bytes // 1024 // 1024} MB", file=path,
                max=max_bytes // 1024 // 1024)
        return f

    for key in ("top", "bottom"):
        ref = kit["images"].get(key)
        if not ref:
            continue
        f = need(ref["file"], f"images.{key}", IMAGE_EXT, IMAGE_BYTES)
        if f is not None and _ext(ref["file"]) != "svg":
            long_side = max(f.get("width") or 0, f.get("height") or 0)
            if long_side < MIN_IMAGE_PX:
                add("image-too-small", f"images.{key}", f"images.{key}: {ref['file']} is {long_side} px on its long side; at least {MIN_IMAGE_PX} px",
                    file=ref["file"], px=long_side, min=MIN_IMAGE_PX)
    if kit.get("model"):
        need(kit["model"]["file"], "model", MODEL_EXT, MODEL_BYTES)
        if kit["model"].get("lite"):
            need(kit["model"]["lite"], "model", ("glb",), MODEL_BYTES)
    for i, doc in enumerate(kit["documents"]):
        at = f"documents.{i}"
        if not doc.get("url") and not doc.get("file"):
            add("document-empty", at, f"{at}: give a URL or a file", title=doc["title"])
        if doc.get("file") and not doc["redistributable"]:
            add("document-not-shareable", at, f"{at}: a file is kept only when its licence allows sharing it", title=doc["title"])
        if doc.get("file"):
            need(doc["file"], at, DOCUMENT_EXT, DOCUMENT_BYTES)
    named = {kit["images"]["top"]["file"], (kit["images"].get("bottom") or {}).get("file"), (kit.get("model") or {}).get("file"),
             (kit.get("model") or {}).get("lite"), *(d.get("file") for d in kit["documents"])}
    for path in files:
        if path not in named:
            add("file-unused", "files", f"{path} is in the kit but board.json does not name it", step="visuals", file=path)
    if len(files) > MAX_FILES or sum(f["size"] for f in files.values()) > KIT_BYTES:
        add("kit-too-large", "files", "The kit has too many or too large files", step="visuals", max=KIT_BYTES // 1024 // 1024)


def _check_firmware(kit: dict, mcu, add) -> None:
    emu = kit.get("emulator")
    if not emu:
        return
    supported = (mcu or {}).get("emulator", {}).get("engine") if mcu else None
    if mcu and supported != emu["engine"]:
        add("emulator-unsupported", "emulator.engine", f"emulator.engine: the {mcu['name']} runs in {supported or 'no emulator'}, not {emu['engine']}",
            engine=emu["engine"], mcu=mcu["name"], supported=supported or "-")
    consoles = [o["peripheral"] for o in kit["onboard"] if o["kind"] == "console"]
    if emu["console"] not in consoles:
        add("emulator-console", "emulator.console", f"emulator.console: {emu['console']} is not a console in onboard[]", console=emu["console"])


def level_of(kit: dict, mcu) -> tuple[str, list[str]]:
    kinds = {o["kind"] for o in kit["onboard"]}
    needs = ([] if "console" in kinds else ["console"]) + ([] if kinds & {"led", "button"} else ["led-or-button"])
    if needs:
        return "catalog", needs
    emu = kit.get("emulator")
    needs = ([] if mcu and mcu.get("emulator") else ["mcu-emulator"]) + ([] if emu else ["emulator"])
    needs += [] if emu and "ok" in emu["peripherals"].values() else ["emulator-tested"]
    needs += [] if kit["toolchains"] else ["toolchain"]
    return ("simulated", needs) if needs else ("emulated", [])
