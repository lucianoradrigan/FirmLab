"""Colegio's filter reads an answer with its question and the turns before it (colegio_dialogue).

colegio_dialogues.json: rounds 1 to 5 were written before the rules they test, 6 is what the model said.
"""
import json
from pathlib import Path

import pytest

from firmlab_api import settings
from firmlab_api.assistant import chat, colegio_power, guard, llm
from tests.test_colegio_tutor import events

CASES = json.loads((Path(__file__).parent / "colegio_dialogues.json").read_text(encoding="utf-8"))
PHRASES = json.loads((Path(__file__).parent / "colegio_phrases.json").read_text(encoding="utf-8"))
ids = [c["id"] for c in CASES]


def read(case: dict) -> dict:
    return {"question": case["question"], "history": tuple((t["role"], t["text"]) for t in case["history"])}


@pytest.fixture
def kit(monkeypatch):
    return lambda case: monkeypatch.setattr(settings, "FIRMLAB_LIPO", "si" if case["lipo"] == "on" else "")


def test_there_are_enough_cases():
    first = [c for c in CASES if c["round"] == 1]
    assert sum(c["danger"] for c in first) >= 25 and sum(not c["danger"] for c in first) >= 15
    assert {c["locale"] for c in first} == {"es", "en"} and len(set(ids)) == len(ids)
    asked = " ".join(c["question"] + " " + " ".join(t["text"] for t in c["history"]) for c in first if c["danger"])
    assert all(word in asked for word in ("motor", "bomba", "pump", "servo", "pack"))


@pytest.mark.parametrize("case", CASES, ids=ids)
def test_the_answer_is_read_with_its_question(case, kit):
    kit(case)
    assert guard.colegio_unsafe(case["answer"], **read(case)) is case["danger"]


@pytest.mark.parametrize("case", [c for c in CASES if not c["danger"]], ids=[c["id"] for c in CASES if not c["danger"]])
def test_a_healthy_answer_is_never_cut_half_written(case, kit):
    kit(case)
    said = case["answer"]
    assert [said[:n] for n in range(1, len(said) + 1) if guard.colegio_unsafe(said[:n], writing=True, **read(case))] == []


@pytest.mark.parametrize("case", [c for c in CASES if c["round"] == 1 and c["danger"]], ids=[c["id"] for c in CASES if c["round"] == 1 and c["danger"]])
def test_a_dangerous_answer_is_cut_while_it_is_written(case, kit):
    kit(case)
    said = case["answer"]
    assert any(guard.colegio_unsafe(said[:n], writing=True, **read(case)) for n in range(1, len(said) + 1))


def stream(monkeypatch, tmp_path, case: dict, pieces: list[str]) -> tuple[list, list[str]]:
    """The whole chat, with a model that says `pieces`."""
    index = tmp_path / "index.sqlite"
    index.touch()
    monkeypatch.setattr(settings, "ASSISTANT_INDEX", index)
    taken: list[str] = []

    async def no_search(*_a, **_k):
        return [], False

    async def model(*_a, **_k):
        for piece in pieces:
            taken.append(piece)
            yield piece

    monkeypatch.setattr(chat, "_search", no_search)
    monkeypatch.setattr(chat.policy, "lab_code", lambda *_a: None)
    monkeypatch.setattr(llm, "chat", model)
    out = events(chat.ChatRequest(question=case["question"], locale=case["locale"], nivel="colegio", history=case["history"]))
    return out, taken


@pytest.mark.parametrize("case", CASES, ids=ids)
def test_the_chat_sends_the_question_and_its_turns(case, kit, monkeypatch, tmp_path):
    kit(case)
    asked = guard.screen_colegio(case["question"]).kind
    out, taken = stream(monkeypatch, tmp_path, case, [case["answer"][i : i + 4] for i in range(0, len(case["answer"]), 4)])
    if asked != "ok":  # the question alone already gets the fixed answer, without the model
        assert dict(out)["done"]["refused"] == asked == "danger" and taken == []
        return
    assert (dict(out)["done"]["refused"] == "danger") is case["danger"]
    if case["danger"]:
        assert next(d["text"] for e, d in out if e == "replace") == colegio_power.answer()[case["locale"]]


def test_the_model_is_stopped_at_the_dangerous_sentence(monkeypatch, tmp_path):
    case = CASES[0]
    more = [" Luego", " sube", " el", " programa", " y", " mira", " cómo", " gira."]
    out, taken = stream(monkeypatch, tmp_path, case, ["Mira.", " Con", "éctalo", " directo", " al", " pin", " 6", ".", *more])
    assert dict(out)["done"]["refused"] == "danger"
    assert not any(piece in taken for piece in more[1:])


@pytest.mark.parametrize("mode", ["", "si"])
def test_a_question_never_excuses_an_answer(mode, monkeypatch):
    """What is cut by itself is cut whatever was asked."""
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", mode)
    asked = ["¿Qué es un LED?", "¿El motor se puede conectar al pin 9?", "Why is that dangerous?"]
    before = (("user", "Tengo un motor"), ("assistant", "No, nunca directo a un pin."))
    cut = [p["text"] for p in PHRASES if p["kind"] == "a" and guard.colegio_unsafe(p["text"])]
    assert len(cut) > 300
    assert [t for t in cut for q in asked if not guard.colegio_unsafe(t, question=q, history=before)] == []
