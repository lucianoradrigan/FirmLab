"""C1.7: what the School pages say, judged by the rule the tutor obeys. The web has its own texts (the
bench, "For teachers", the shopping lists, the rubrics): a change of the rule on one side only fails here.
The numbers and the parts are compared the other way round, in apps/web/src/features/colegio/server-rule.test.ts."""

from __future__ import annotations

import json
from collections.abc import Iterator

import pytest

from firmlab_api import settings
from firmlab_api.assistant import guard

LOCALES = settings.REPO / "apps" / "web" / "src" / "locales"

# They name what is stopped, to say that it is: the bench's own block, and "charging is not taught here".
SAYS_IT_IS_STOPPED = {"lipo.blockedBench", "lipo.charge"}


def strings(node: object, path: tuple[str, ...] = ()) -> Iterator[tuple[str, str]]:
    if isinstance(node, str):
        yield ".".join(path), node
    elif isinstance(node, (dict, list)):
        for key, value in node.items() if isinstance(node, dict) else enumerate(node):
            yield from strings(value, (*path, str(key)))


@pytest.mark.parametrize("locale", ["es", "en"])
@pytest.mark.parametrize("name", ["colegio", "docentes"])
def test_no_text_of_the_school_pages_goes_past_the_tutors_rule(locale, name, monkeypatch):
    texts = list(strings(json.loads((LOCALES / locale / f"{name}.json").read_text(encoding="utf-8"))))
    assert len(texts) > 400
    past = []
    for path, text in texts:
        # The kit's own texts are shown only where it is allowed.
        monkeypatch.setattr(settings, "FIRMLAB_LIPO", "si" if "lipo" in path.lower() else "")
        if path not in SAYS_IT_IS_STOPPED and guard.colegio_unsafe(text):
            past.append((path, text))
    assert past == []


@pytest.mark.parametrize("locale", ["es", "en"])
def test_the_tutor_answers_about_every_project(locale, monkeypatch):
    """A project's own title, goal and challenge, asked back to the tutor, are never taken for a danger."""
    projects = dict(strings(json.loads((LOCALES / locale / "colegio.json").read_text(encoding="utf-8"))["projects"]))
    titles = [t for p, t in projects.items() if p.split(".")[-1] in ("title", "goal", "challenge")]
    assert len(titles) >= 42
    for mode in ("", "si"):
        monkeypatch.setattr(settings, "FIRMLAB_LIPO", mode)
        assert [t for t in titles if guard.screen_colegio(t).kind == "danger"] == []
