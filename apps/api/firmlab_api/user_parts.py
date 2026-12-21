"""Parts added from the platform (#/parts/new): one module.json each, outside the git tree.

The same rules as packages/pack-schema/src/user-part.ts (a narrower profile of module.json: wired,
drawn and checked like any part, never simulated); fixtures/user-part-cases.json holds the cases
both must agree on. Each part lives in USER_PARTS_DIR/<id>.json. Bodies are untrusted: size limit,
plain JSON only, nothing is executed.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from . import settings

MAX_BYTES = 32 * 1024
LIMITS = {"name": 80, "description": 400, "note": 160, "signals": 16, "addresses": 8, "volts": 24, "safety": 6}

USER_FIELDS = ("id", "name", "kind", "description", "bus", "signals", "i2c", "supply", "drives", "generic",
               "datasheet", "safety", "simulation")
# The rest of module.json (packages/pack-schema/src/module.ts): for the course's own packs only.
MODULE_FIELDS = (*USER_FIELDS, "$schema", "nivel", "power", "verify", "load", "inputHigh", "onboard",
                 "tolerancias_reposo")

KINDS = ("input", "sensor", "actuator", "display", "peripheral")
MODULE_BUSES = ("gpio", "adc", "pwm", "i2c", "spi", "onewire", "uart")
USER_BUSES = ("gpio", "pwm", "adc", "i2c", "spi")
SIGNAL_NEEDS = ("gpio-in", "gpio-out", "adc", "pwm", "i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck",
                "spi-cs", "uart-tx", "uart-rx")
SENSOR_MODELS = ("analog", "digital-in", "digital-out", "pulse", "i2c-registers", "spi-device", "none")
PART_MODELS = ("servo", "dc-motor", "relay", "buzzer-active", "buzzer-passive", "ws2812", "hc-sr04", "ldr", "keypad")
SIM_ENGINES = ("avr8js", "qemu-esp32s3", "renode-stm32g474", "python-mock")

PACK_ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")
USER_ID = re.compile(r"^[a-z0-9][a-z0-9-]{1,47}$")
SIGNAL_NAME = re.compile(r"^[A-Za-z0-9_+/-]{1,16}$")
EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")

_SERIAL = ("i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx")
BUS_NEEDS = {
    "i2c": (("i2c-sda", "i2c-scl"), ("spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx")),
    "spi": (("spi-sck", "spi-mosi", "spi-cs"), ("i2c-sda", "i2c-scl", "uart-tx", "uart-rx")),
    "gpio": ((), _SERIAL),
    "pwm": ((), _SERIAL),
    "adc": ((), _SERIAL),
}


class Invalid(ValueError):
    """The body does not have module.json's shape; `field` says where."""

    def __init__(self, field: str):
        super().__init__(field)
        self.field = field


def _text(v, field: str) -> None:
    if not isinstance(v, str) or not v:
        raise Invalid(field)


def _number(v, field: str, positive: bool = False) -> None:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or (positive and v <= 0):
        raise Invalid(field)


def _strict(obj, field: str, required: tuple[str, ...], optional: tuple[str, ...] = ()) -> dict:
    if not isinstance(obj, dict) or any(k not in (*required, *optional) for k in obj) or any(k not in obj for k in required):
        raise Invalid(field)
    return obj


def _enum(v, options: tuple[str, ...], field: str) -> None:
    if v not in options:
        raise Invalid(field)


def _shape(part: dict) -> None:
    """module.json's schema (zod in module.ts) for the user fields."""
    _strict(part, "", ("id", "name", "kind", "description", "bus", "signals", "generic", "datasheet", "simulation"),
            ("i2c", "supply", "drives", "safety"))
    if not isinstance(part["id"], str) or not PACK_ID.match(part["id"]):
        raise Invalid("id")
    _text(part["name"], "name")
    _enum(part["kind"], KINDS, "kind")
    _text(part["description"], "description")
    _enum(part["bus"], MODULE_BUSES, "bus")
    if not isinstance(part["signals"], list) or not part["signals"]:
        raise Invalid("signals")
    for i, s in enumerate(part["signals"]):
        _strict(s, f"signals.{i}", ("name", "needs"), ("note",))
        _text(s["name"], f"signals.{i}.name")
        _enum(s["needs"], SIGNAL_NEEDS, f"signals.{i}.needs")
        if "note" in s:
            _text(s["note"], f"signals.{i}.note")
    if "i2c" in part:
        i2c = _strict(part["i2c"], "i2c", ("addresses", "default"), ("select",))
        if not isinstance(i2c["addresses"], list) or not i2c["addresses"]:
            raise Invalid("i2c.addresses")
        for a in i2c["addresses"]:
            if isinstance(a, bool) or not isinstance(a, int) or not 0x08 <= a <= 0x77:
                raise Invalid("i2c.addresses")
        if isinstance(i2c["default"], bool) or not isinstance(i2c["default"], int):
            raise Invalid("i2c.default")
        if "select" in i2c:
            _text(i2c["select"], "i2c.select")
    if "supply" in part:
        supply = _strict(part["supply"], "supply", ("min", "max"), ("note",))
        _number(supply["min"], "supply.min", positive=True)
        _number(supply["max"], "supply.max", positive=True)
        if "note" in supply:
            _text(supply["note"], "supply.note")
    if "drives" in part:
        _number(part["drives"], "drives", positive=True)
    if not isinstance(part["generic"], bool):
        raise Invalid("generic")
    sheet = part["datasheet"]
    if sheet is not None:
        _strict(sheet, "datasheet", ("title", "url", "cite"))
        _text(sheet["title"], "datasheet.title")
        _text(sheet["url"], "datasheet.url")
        url = urlparse(sheet["url"])
        if not url.scheme or not (url.netloc or url.path):
            raise Invalid("datasheet.url")
        if not isinstance(sheet["cite"], list) or not sheet["cite"]:
            raise Invalid("datasheet.cite")
        for i, c in enumerate(sheet["cite"]):
            _strict(c, f"datasheet.cite.{i}", ("what", "where"))
            _text(c["what"], f"datasheet.cite.{i}.what")
            _text(c["where"], f"datasheet.cite.{i}.where")
    if "safety" in part:
        if not isinstance(part["safety"], list) or not part["safety"]:
            raise Invalid("safety")
        for i, s in enumerate(part["safety"]):
            _strict(s, f"safety.{i}", ("en", "es"))
            _text(s["en"], f"safety.{i}.en")
            _text(s["es"], f"safety.{i}.es")
    sim = _strict(part["simulation"], "simulation", ("model", "engines"), ("part", "note"))
    _enum(sim["model"], SENSOR_MODELS, "simulation.model")
    if "part" in sim:
        _enum(sim["part"], PART_MODELS, "simulation.part")
    if not isinstance(sim["engines"], list):
        raise Invalid("simulation.engines")
    for e in sim["engines"]:
        _enum(e, SIM_ENGINES, "simulation.engines")
    if "note" in sim:
        _text(sim["note"], "simulation.note")


def _texts(value, path: str, out: list[tuple[str, str]]) -> None:
    if isinstance(value, str):
        out.append((path, value))
    elif isinstance(value, list):
        for i, v in enumerate(value):
            _texts(v, f"{path}[{i}]", out)
    elif isinstance(value, dict):
        for k, v in value.items():
            _texts(v, f"{path}.{k}" if path else k, out)


def _issue(code: str, field: str, **params) -> dict:
    return {"code": code, "field": field, **({"params": params} if params else {})}


def _id_issues(part_id, taken: set[str]) -> list[dict]:
    if not isinstance(part_id, str):
        return []
    if not USER_ID.match(part_id):
        return [_issue("id", "id")]
    return [_issue("id_taken", "id")] if part_id in taken else []


def check(part, taken: set[str]) -> list[dict]:
    """The issues of a user part (empty: it can be kept); `taken` holds the ids already in use."""
    if len(json.dumps(part, ensure_ascii=False)) > MAX_BYTES:
        return [_issue("too_large", "")]
    if not isinstance(part, dict):
        return [_issue("schema", "")]
    unknown = [k for k in part if k not in MODULE_FIELDS]
    if unknown:
        return [_issue("schema", unknown[0])]
    extra = [k for k in part if k not in USER_FIELDS]
    own = {k: v for k, v in part.items() if k not in extra}
    try:
        _shape(own)
    except Invalid as e:
        # The first field with a problem, and the id's own checks when it is a string.
        return [_issue("schema", e.field), *_id_issues(own.get("id"), taken)]
    issues = [_issue("field_not_allowed", k) for k in extra]
    lim = LIMITS
    issues.extend(_id_issues(own["id"], taken))
    for field in ("name", "description"):
        if len(own[field]) > lim[field]:
            issues.append(_issue("too_long", field, max=lim[field]))

    bus = own["bus"] if own["bus"] in USER_BUSES else None
    if not bus:
        issues.append(_issue("bus", "bus"))
    signals = own["signals"]
    if len(signals) > lim["signals"]:
        issues.append(_issue("too_many", "signals", max=lim["signals"]))
    seen: set[str] = set()
    for i, s in enumerate(signals):
        if not SIGNAL_NAME.match(s["name"]):
            issues.append(_issue("signal_name", f"signals[{i}].name"))
        key = s["name"].upper()
        if key in seen:
            issues.append(_issue("signal_duplicate", f"signals[{i}].name", name=s["name"]))
        seen.add(key)
        if len(s.get("note", "")) > lim["note"]:
            issues.append(_issue("too_long", f"signals[{i}].note", max=lim["note"]))
    if bus:
        one, banned = BUS_NEEDS[bus]
        for need in one:
            n = sum(1 for s in signals if s["needs"] == need)
            if n != 1:
                issues.append(_issue("bus_signals", "signals", need=need, count=n))
        for s in signals:
            if s["needs"] in banned:
                issues.append(_issue("bus_signals", "signals", need=s["needs"], count=-1))
        if bus == "adc" and not any(s["needs"] == "adc" for s in signals):
            issues.append(_issue("bus_signals", "signals", need="adc", count=0))

    i2c = own.get("i2c")
    if own["bus"] == "i2c" and not i2c:
        issues.append(_issue("i2c_missing", "i2c"))
    if own["bus"] != "i2c" and i2c:
        issues.append(_issue("i2c_extra", "i2c"))
    if i2c:
        if len(i2c["addresses"]) > lim["addresses"]:
            issues.append(_issue("too_many", "i2c.addresses", max=lim["addresses"]))
        if len(set(i2c["addresses"])) != len(i2c["addresses"]):
            issues.append(_issue("i2c_duplicate", "i2c.addresses"))
        if i2c["default"] not in i2c["addresses"]:
            issues.append(_issue("i2c_default", "i2c.default"))

    supply = own.get("supply")
    if supply:
        if supply["min"] > supply["max"]:
            issues.append(_issue("supply_range", "supply"))
        if supply["max"] > lim["volts"]:
            issues.append(_issue("volts", "supply.max", max=lim["volts"]))
    if "drives" in own and own["drives"] > lim["volts"]:
        issues.append(_issue("volts", "drives", max=lim["volts"]))

    sheet = own["datasheet"]
    if not own["generic"] and sheet is None:
        issues.append(_issue("datasheet_missing", "datasheet"))
    if sheet is not None and not re.match(r"^https?://", sheet["url"], re.IGNORECASE):
        issues.append(_issue("datasheet_url", "datasheet.url"))
    if "safety" in own and len(own["safety"]) > lim["safety"]:
        issues.append(_issue("too_many", "safety", max=lim["safety"]))

    sim = own["simulation"]
    if sim["model"] != "none" or sim["engines"] or "part" in sim:
        issues.append(_issue("simulation", "simulation"))

    texts: list[tuple[str, str]] = []
    _texts(own, "", texts)
    issues.extend(_issue("email", field) for field, value in texts if field != "datasheet.url" and EMAIL.search(value))
    return issues


# --------------------------------------------------------------------- storage


def parts_dir() -> Path:
    path = settings.USER_PARTS_DIR
    path.mkdir(parents=True, exist_ok=True)
    return path


def pack_ids() -> set[str]:
    root = settings.REPO / "packs" / "components"
    return {p.parent.name for p in root.glob("*/module.json")}


def list_all() -> list[dict]:
    root = settings.USER_PARTS_DIR
    if not root.is_dir():
        return []
    out = []
    for f in sorted(root.glob("*.json")):
        if not USER_ID.match(f.stem):
            continue
        try:
            part = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(part, dict) and part.get("id") == f.stem:
            out.append(part)
    return out


def taken() -> set[str]:
    return pack_ids() | {p["id"] for p in list_all()}


def save(part: dict) -> dict:
    root = parts_dir()
    target = root / f"{part['id']}.json"
    fd, tmp = tempfile.mkstemp(prefix=".new-", suffix=".json", dir=root)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump(part, out, ensure_ascii=False, indent=2)
        # link() fails if the id was taken in the meantime: never overwrite a part
        os.link(tmp, target)
    finally:
        os.unlink(tmp)
    return part


def delete(part_id: str) -> bool:
    target = settings.USER_PARTS_DIR / f"{part_id}.json"
    if not USER_ID.match(part_id) or not target.is_file():
        return False
    target.unlink()
    return True
