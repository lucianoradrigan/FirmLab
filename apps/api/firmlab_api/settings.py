"""Where things live. The repo is mounted at /repo in the container; overridable for tests."""
from __future__ import annotations

import os
from pathlib import Path

from .env import setting

REPO = Path(setting("REPO", str(Path(__file__).resolve().parents[3])))
KICAD_SHARE = Path(os.environ.get("KICAD_SHARE", "/usr/share/kicad"))
SYMBOLS = KICAD_SHARE / "symbols"
FOOTPRINTS = KICAD_SHARE / "footprints"
MODELS = KICAD_SHARE / "3dmodels"
COMPONENTS = REPO / "packs" / "components"
CACHE = Path(setting("CACHE", str(REPO / ".cache" / "api")))

# Uploaded projects: generous for a student board, small enough to refuse an archive bomb.
MAX_UPLOAD = 20 * 1024 * 1024
MAX_UNPACKED = 120 * 1024 * 1024
MAX_ENTRIES = 600
# One KiCad run at a time per check kind; each may take this long.
KICAD_TIMEOUT = 120

# Assistant (Etapa 7): a local LLM behind Ollama, off unless the `ollama` profile runs.
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://ollama:11434").rstrip("/")
# Etapa 11.10: where the model server is and which API it speaks ("ollama", or "openai" for
# llama.cpp, LM Studio and other OpenAI-compatible servers), and the backend mode make chose
# (cpu, nvidia, amd, vulkan, native): shown in the health check, so a slow answer is explainable.
ASSISTANT_LLM_URL = os.environ.get("ASSISTANT_LLM_URL", OLLAMA_URL).rstrip("/")
ASSISTANT_LLM_API = os.environ.get("ASSISTANT_LLM_API", "ollama")
LLM_BACKEND = os.environ.get("LLM_BACKEND", "cpu")
ASSISTANT_MODEL = os.environ.get("ASSISTANT_MODEL", "qwen3.5:9b")
# Etapa 12.6: answers at a time and how many may wait in line (presets: infra/presets).
ASSISTANT_SLOTS = max(1, int(os.environ.get("ASSISTANT_SLOTS", 1)))
ASSISTANT_QUEUE = max(0, int(os.environ.get("ASSISTANT_QUEUE", 4)))
ASSISTANT_EMBED_MODEL = os.environ.get("ASSISTANT_EMBED_MODEL", "qwen3-embedding:0.6b")
ASSISTANT_INDEX = Path(os.environ.get("ASSISTANT_INDEX", REPO / ".cache" / "assistant" / "index.sqlite"))
# Context window, and how many sources go into it.
ASSISTANT_NUM_CTX = int(os.environ.get("ASSISTANT_NUM_CTX", 8192))
ASSISTANT_SOURCES = int(os.environ.get("ASSISTANT_SOURCES", 6))
# Characters of each source that go into the prompt, and the longest answer in tokens (0: no cap).
ASSISTANT_SOURCE_CHARS = int(os.environ.get("ASSISTANT_SOURCE_CHARS", 2400))
ASSISTANT_NUM_PREDICT = int(os.environ.get("ASSISTANT_NUM_PREDICT", 0))
# Load the models when the API starts, so the first student does not wait for it.
ASSISTANT_WARM_UP = os.environ.get("ASSISTANT_WARM_UP", "1") == "1"
# Retrieval: the BM25 and vector votes in the rank fusion, and the cosine distance above which the
# best source is too far to trust (the prompt then asks to say "I don't know").
ASSISTANT_WEIGHTS = tuple(float(w) for w in os.environ.get("ASSISTANT_WEIGHTS", "1,1").split(","))[:2]
ASSISTANT_MAX_DISTANCE = float(os.environ.get("ASSISTANT_MAX_DISTANCE", 0.62))
# A first answer on CPU loads the model (~10 s) and reads ~4k tokens of sources.
ASSISTANT_TIMEOUT = float(os.environ.get("ASSISTANT_TIMEOUT", 300))

# Boards added through the API (Etapa 9): outside the git tree, a named volume in deploy.
BOARDS_DIR = Path(setting("BOARDS", str(REPO / ".cache" / "boards")))
# Who may add and remove them: "open" (development), "off", or login groups ("teachers,admins")
# that the proxy passes in X-Auth-Request-Groups (AUTH=oidc).
BOARDS_EDITORS = os.environ.get("BOARDS_EDITORS", "open")
# Parts added from the platform (#/parts/new): next to the boards, so a deploy keeps them in the
# same volume; the same people who may add boards may add them.
USER_PARTS_DIR = Path(setting("USER_PARTS", str(BOARDS_DIR / "_parts")))

# Etapa 24: the section fixed for the whole course ("colegio", "universidad" or empty: each student
# chooses). With "colegio", PhD Radrigan always answers with the Colegio rules.
FIRMLAB_SECCION = os.environ.get("FIRMLAB_SECCION", "").strip().lower()
# Línea T, T2c.3: "si" lets Colegio use a LiPo kit for motors, prepared by an adult; anything else, no.
# Only the server decides it for the tutor: nothing in a student's request can turn it on.
FIRMLAB_LIPO = os.environ.get("FIRMLAB_LIPO", "").strip().lower()
# Who sees the Colegio challenges' solutions: "open" (anyone, with the teacher-mode switch and its
# warning) or login groups ("docentes,admins") from X-Auth-Request-Groups (AUTH=oidc).
FIRMLAB_DOCENTES = os.environ.get("FIRMLAB_DOCENTES", "open")
