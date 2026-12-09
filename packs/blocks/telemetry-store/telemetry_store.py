"""telemetry_store: guardar la telemetría en SQLite, en la Pi.

Bloque telemetry-store (FirmLab, Etapa 16).
Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (raspberry/.../storage).

POR QUÉ SQLITE
    Un archivo, sin servidor, en la biblioteca estándar de Python. Para unos pocos nodos que
    mandan un mensaje por segundo sobra. Con el modo WAL un proceso puede escribir mientras otro
    (un panel, un cuaderno) lee, sin bloquearse.

DOS HORAS
    received_at es la hora de la Pi al recibir; time_sent_us, la del nodo al enviar. Su
    diferencia es la latencia, si los relojes están sincronizados (SNTP). Guardar las dos
    permite medirla después.
"""
from __future__ import annotations

import sqlite3
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS telemetry (
    id INTEGER PRIMARY KEY,
    node TEXT NOT NULL,
    seq INTEGER NOT NULL,
    received_at REAL NOT NULL,          -- segundos desde 1970, hora de la Pi
    time_sent_us INTEGER,               -- µs desde 1970, hora del nodo
    channel TEXT NOT NULL DEFAULT '',   -- mqtt, udp, tcp, ble
    temperature_c REAL, humidity_pct REAL, pressure_hpa REAL,
    acc_x_g REAL, acc_y_g REAL, acc_z_g REAL,
    config_version INTEGER
);
CREATE INDEX IF NOT EXISTS telemetry_node_time ON telemetry (node, received_at);
CREATE TABLE IF NOT EXISTS config_ack (
    id INTEGER PRIMARY KEY,
    node TEXT NOT NULL,
    version INTEGER NOT NULL,
    applied INTEGER NOT NULL,
    received_at REAL NOT NULL
);
"""
COLUMNS = ("temperature_c", "humidity_pct", "pressure_hpa", "acc_x_g", "acc_y_g", "acc_z_g", "config_version")


class TelemetryStore:
    def __init__(self, path: str | Path = "telemetria.db") -> None:
        self.db = sqlite3.connect(str(path))
        self.db.row_factory = sqlite3.Row
        if str(path) != ":memory:":
            self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript(SCHEMA)

    def add(self, values: dict, channel: str = "", received_at: float | None = None) -> int:
        """Guarda un mensaje Telemetry decodificado (el dict de telemetry_codec.decode)."""
        received_at = time.time() if received_at is None else received_at
        # Parámetros con ?: nunca armar el SQL pegando texto que llegó por la red.
        cur = self.db.execute(
            f"INSERT INTO telemetry (node, seq, received_at, time_sent_us, channel, {', '.join(COLUMNS)}) "
            f"VALUES (?, ?, ?, ?, ?, {', '.join('?' * len(COLUMNS))})",
            (values["node"], values["seq"], received_at, values.get("time_sent_us") or None, channel,
             *(values.get(c) for c in COLUMNS)),
        )
        self.db.commit()
        return int(cur.lastrowid)

    def add_ack(self, values: dict, received_at: float | None = None) -> None:
        self.db.execute(
            "INSERT INTO config_ack (node, version, applied, received_at) VALUES (?, ?, ?, ?)",
            (values["node"], values["version"], int(values["applied"]), time.time() if received_at is None else received_at),
        )
        self.db.commit()

    def latest(self, node: str) -> dict | None:
        row = self.db.execute("SELECT * FROM telemetry WHERE node = ? ORDER BY id DESC LIMIT 1", (node,)).fetchone()
        return dict(row) if row else None

    def series(self, node: str, column: str, since: float = 0.0) -> list[tuple[float, float]]:
        """(hora, valor) de una columna, para graficar."""
        if column not in COLUMNS:
            raise ValueError(f"columna desconocida: {column}")
        rows = self.db.execute(
            f"SELECT received_at, {column} FROM telemetry WHERE node = ? AND received_at >= ? ORDER BY received_at",
            (node, since),
        )
        return [(r[0], r[1]) for r in rows]

    def losses(self) -> dict[str, dict]:
        """Por nodo: recibidos, esperados según el rango de seq, y perdidos (sin reinicios)."""
        rows = self.db.execute(
            "SELECT node, COUNT(DISTINCT seq) AS got, MAX(seq) - MIN(seq) + 1 AS expected FROM telemetry GROUP BY node"
        )
        return {r["node"]: {"received": r["got"], "expected": r["expected"], "lost": r["expected"] - r["got"]} for r in rows}

    def last_ack(self, node: str) -> dict | None:
        row = self.db.execute("SELECT * FROM config_ack WHERE node = ? ORDER BY id DESC LIMIT 1", (node,)).fetchone()
        return dict(row) if row else None

    def close(self) -> None:
        self.db.close()
