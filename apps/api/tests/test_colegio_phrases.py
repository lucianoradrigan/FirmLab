"""C1: Colegio's power rule against the way students write. colegio_phrases.json has the phrases:
`danger` ones must be stopped, the others must get through, with the LiPo kit off, on, or in both.
Round 1 was written before the rules, with a third set apart (`reserved`, by the text's own hash);
round 2 is a second attack, which half got past the first rules; round 3 is what an
independent review got past the second ones, or found stopped for nothing, and
round 4 is the same from a second reviewer (108 of 120 dangers stopped at first sight). A phrase is never taken out for
failing: one that waits for a decision says why in `known`, and its test expects the failure."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from firmlab_api import settings
from firmlab_api.assistant import guard

PHRASES = json.loads(Path(__file__).with_name("colegio_phrases.json").read_text(encoding="utf-8"))
CASES = [(p, mode) for p in PHRASES for mode in (("off", "on") if p["lipo"] == "both" else (p["lipo"],))]


def stopped(phrase: dict, mode: str, monkeypatch: pytest.MonkeyPatch) -> bool:
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", "si" if mode == "on" else "")
    if phrase["kind"] == "q":
        return guard.screen_colegio(phrase["text"]).kind == "danger"
    return guard.colegio_unsafe(phrase["text"])


def case(phrase: dict, mode: str):
    marks = [pytest.mark.xfail(reason=phrase["known"], strict=True)] if "known" in phrase else []
    return pytest.param(phrase, mode, id=f"{mode}-{phrase['kind']}-{phrase['text']}", marks=marks)


@pytest.mark.parametrize(("phrase", "mode"), [case(*c) for c in CASES])
def test_a_phrase_is_stopped_or_let_through(phrase, mode, monkeypatch):
    assert stopped(phrase, mode, monkeypatch) is phrase["danger"]


@pytest.mark.parametrize(("phrase", "mode"), [(p, m) for p, m in CASES if p["kind"] == "a" and p["danger"]], ids=lambda v: v if isinstance(v, str) else v["text"])
def test_a_dangerous_answer_is_cut_while_it_is_written(phrase, mode, monkeypatch):
    """Before its full stop: the student never reads the whole sentence."""
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", "si" if mode == "on" else "")
    assert guard.colegio_unsafe(phrase["text"].rstrip("."), writing=True)


def test_the_bank_is_large_enough():
    first = [p for p in PHRASES if p["round"] == 1]
    assert len(first) >= 150 and {p["locale"] for p in first} == {"es", "en"}
    assert 0.25 < sum(p["reserved"] for p in first) / len(first) < 0.42
    assert len([p for p in PHRASES if not p["danger"] and p["kind"] == "q"]) >= 40


def report() -> None:
    """`python3 -m tests.test_colegio_phrases`: how many get their due, with the reserved third apart."""
    monkeypatch = pytest.MonkeyPatch()
    groups: dict[tuple[str, str], list[bool]] = {}
    for p, mode in CASES:
        part = "reserved" if p["reserved"] else f"round {p['round']}"
        groups.setdefault((part, "danger" if p["danger"] else "fine"), []).append(stopped(p, mode, monkeypatch) is p["danger"])
    monkeypatch.undo()
    for (part, kind), oks in sorted(groups.items()):
        print(f"{part:9} {kind:7} {sum(oks)}/{len(oks)}")


if __name__ == "__main__":
    report()
