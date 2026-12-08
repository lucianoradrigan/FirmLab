import importlib.util
import os
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
os.environ.setdefault("EMBEDDED_IA_REPO", str(REPO))


def load_bridge(engine: str):
    """Los puentes viven en packs/emulators/<motor>/bridge.py (corren dentro de su imagen)."""
    path = REPO / "packs" / "emulators" / engine / "bridge.py"
    spec = importlib.util.spec_from_file_location(f"bridge_{engine.replace('-', '_')}", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses busca su módulo ahí
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="session")
def qemu_bridge():
    return load_bridge("qemu-esp32s3")


@pytest.fixture(scope="session")
def renode_bridge():
    return load_bridge("renode-stm32g474")


docker = pytest.mark.skipif(
    os.environ.get("RUNNER_DOCKER_TESTS") != "1", reason="RUNNER_DOCKER_TESTS=1: compila y emula de verdad"
)
