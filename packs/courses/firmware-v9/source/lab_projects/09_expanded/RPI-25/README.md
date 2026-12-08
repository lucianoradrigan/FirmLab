# Idempotent SQLite telemetry ingestion

Make duplicate delivery safe using a composite key; reject invalid data and separate measurement time from receive time.

Hardware:
- Gateway: Any Pi model with supported Raspberry Pi OS
- Input: Local NDJSON stream, one JSON object per line
- Storage: Local SQLite database; retain node_id and boot_id and sequence

Steps:
1. Create a directory writable by the gateway service user.
2. Run the example with two identical valid records and one malformed record.
3. Inspect row count and the unique key.
4. Restart and repeat: duplicate records should not create extra rows.

printf '%s\n' '{"node":"n1","boot":"b1","seq":0,"t_us":0,"value":1.2}' | python3 main.py
python3 -c 'import sqlite3; print(sqlite3.connect("telemetry.db").execute("select count(*) from samples").fetchone())' 

Pipe the same object twice, inspect one row, restart and send it again. Then change boot ID and verify a second row. Report actual insertion latency, not assumed latency.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.
