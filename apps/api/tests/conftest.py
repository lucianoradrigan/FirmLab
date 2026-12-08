import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("EMBEDDED_IA_REPO", str(ROOT.parents[1]))
# Tests never wait for a model server: no warm-up when the app starts.
os.environ.setdefault("ASSISTANT_WARM_UP", "0")
