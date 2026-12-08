"""FIRMLAB_* settings, with the names from before the rename still read (Etapa 13.1).

The new name wins. An install configured with the old EMBEDDED_IA_* name keeps working, and the log
says once which name to change.
"""
from __future__ import annotations

import logging
import os

LEGACY_PREFIX = "EMBEDDED_IA_"  # the platform's name before FirmLab
_warned: set[str] = set()


def setting(name: str, default: str) -> str:
    """The FIRMLAB_<name> variable, else the legacy EMBEDDED_IA_<name> (with a warning), else default."""
    value = os.environ.get(f"FIRMLAB_{name}")
    if value is not None:
        return value
    legacy = os.environ.get(LEGACY_PREFIX + name)
    if legacy is not None:
        if name not in _warned:
            _warned.add(name)
            logging.getLogger(__name__).warning(
                "%s%s is deprecated: rename it to FIRMLAB_%s", LEGACY_PREFIX, name, name
            )
        return legacy
    return default
