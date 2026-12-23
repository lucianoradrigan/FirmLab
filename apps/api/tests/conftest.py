import importlib.util
import os
import shutil
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("FIRMLAB_REPO", str(ROOT.parents[1]))
# Tests never wait for a model server: no warm-up when the app starts.
os.environ.setdefault("ASSISTANT_WARM_UP", "0")


def kicad_missing() -> str | None:
    """What of KiCad is not on this computer, or None when the tests marked `kicad` can run."""
    from firmlab_api import settings

    if shutil.which("kicad-cli") is None:
        return "kicad-cli is not installed"
    if importlib.util.find_spec("pcbnew") is None:
        return "KiCad's Python module (pcbnew) is not installed"
    for folder in (settings.SYMBOLS, settings.FOOTPRINTS, settings.MODELS):
        if not folder.is_dir():
            return f"KiCad's library {folder} is not installed"
    return None


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """Línea T, T0.7: outside the KiCad image (CI, a laptop) its tests are skipped, saying what is
    missing. `make api-test` runs in the image and sets KICAD_REQUIRED=1: there nothing is skipped,
    so a broken image fails instead of passing in silence."""
    missing = kicad_missing()
    if missing is None or os.environ.get("KICAD_REQUIRED") == "1":
        return
    for item in items:
        if item.get_closest_marker("kicad"):
            item.add_marker(pytest.mark.skip(reason=f"{missing} (make api-test runs it in the KiCad image)"))
