"""Etapa 13.1: FIRMLAB_* settings, and the names from before the rename still read."""
import logging

from firmlab_runner import env


def test_new_name_wins(monkeypatch):
    monkeypatch.setenv("FIRMLAB_PROBE", "new")
    monkeypatch.setenv(env.LEGACY_PREFIX + "PROBE", "old")
    assert env.setting("PROBE", "default") == "new"


def test_legacy_name_still_read_with_a_warning(monkeypatch, caplog):
    monkeypatch.delenv("FIRMLAB_PROBE2", raising=False)
    monkeypatch.setenv(env.LEGACY_PREFIX + "PROBE2", "old")
    with caplog.at_level(logging.WARNING):
        assert env.setting("PROBE2", "default") == "old"
    assert "deprecated" in caplog.text and "FIRMLAB_PROBE2" in caplog.text


def test_default_when_neither(monkeypatch):
    monkeypatch.delenv("FIRMLAB_PROBE3", raising=False)
    monkeypatch.delenv(env.LEGACY_PREFIX + "PROBE3", raising=False)
    assert env.setting("PROBE3", "default") == "default"
