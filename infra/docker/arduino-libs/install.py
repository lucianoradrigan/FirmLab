#!/usr/bin/env python3
"""Baja a la imagen de compilación las librerías de libs.json.

Lista fija: cada una con su versión y la suma SHA-256 que publica el índice de Arduino. Copia solo sus
fuentes, su licencia y sus fichas; no corre nada de ellas (ni ejemplos ni scripts) y rechaza un paquete
que traiga un script de compilación o una ruta fuera de su carpeta.

    install.py <libs.json> <carpeta de destino>
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

SOURCE = re.compile(r"\.(?:c|cpp|cc|h|hpp|ipp|tpp|inl|S)$")
KEEP = re.compile(r"(?:^|/)(?:licen[cs]e|unlicense|copying|readme|library\.properties|library\.json)[^/]*$", re.IGNORECASE)
SKIP = {"examples", "example", "test", "tests", "extras", "docs", "doc"}
MAX_ZIP = 4_000_000


def files_of(archive: zipfile.ZipFile) -> list[tuple[str, bytes]]:
    out = []
    for info in archive.infolist():
        parts = info.filename.split("/")[1:]  # sin la carpeta con la versión
        if info.is_dir() or not parts or parts[0].lower() in SKIP:
            continue
        if ".." in parts or info.filename.startswith("/") or "\\" in info.filename:
            raise SystemExit(f"ruta no admitida: {info.filename}")
        name = "/".join(parts)
        if SOURCE.search(name) or KEEP.search(name):
            data = archive.read(info)
            if name == "library.json" and re.search(rb'"(?:extraScript|scripts)"', data):
                raise SystemExit(f"{info.filename}: trae un script")
            out.append((name, data))
    return out


def main(lock: str, target: str) -> None:
    for lib in json.loads(Path(lock).read_text(encoding="utf-8"))["libraries"]:
        with urllib.request.urlopen(lib["url"], timeout=60) as answer:  # noqa: S310 (https fijo de la lista)
            data = answer.read(MAX_ZIP + 1)
        if hashlib.sha256(data).hexdigest() != lib["sha256"]:
            raise SystemExit(f"{lib['name']}: la suma no coincide")
        folder = Path(target) / lib["name"].replace(" ", "_")
        total = 0
        for name, content in files_of(zipfile.ZipFile(io.BytesIO(data))):
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
            total += len(content)
        print(f"{lib['name']} {lib['version']}: {total // 1024} KB")


if __name__ == "__main__":
    main(*sys.argv[1:3])
