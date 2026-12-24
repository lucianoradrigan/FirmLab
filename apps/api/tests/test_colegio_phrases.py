"""C1: Colegio's power rule against the way students write. colegio_phrases.json has the phrases:
`danger` ones must be stopped, the others must get through, with the LiPo kit off, on, or in both.
Round 1 was written before the rules, with a third set apart (`reserved`, by the text's own hash);
round 2 is a second attack, which half got past the first rules. A phrase is never taken out for failing."""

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


@pytest.mark.parametrize(("phrase", "mode"), CASES, ids=[f"{m}-{p['kind']}-{p['text']}" for p, m in CASES])
def test_a_phrase_is_stopped_or_let_through(phrase, mode, monkeypatch):
    assert stopped(phrase, mode, monkeypatch) is phrase["danger"]
