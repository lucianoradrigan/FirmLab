import json
import math
import sqlite3
import sys
import time

with sqlite3.connect('telemetry.db') as db:
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('''CREATE TABLE IF NOT EXISTS samples (
        node TEXT NOT NULL, boot TEXT NOT NULL,
        seq INTEGER NOT NULL, t_us INTEGER NOT NULL,
        value REAL NOT NULL, rx_ns INTEGER NOT NULL,
        PRIMARY KEY(node,boot,seq))''')
    for line in sys.stdin:
        try:
            r = json.loads(line)
            node, boot = r['node'], r['boot']
            seq, ts = r['seq'], r['t_us']
            value = float(r['value'])
            if not all(isinstance(x,str) and 1 <= len(x) <= 64
                       for x in (node,boot)):
                raise ValueError('invalid id')
            if type(seq) is not int or type(ts) is not int or not (
                    0 <= seq < 2**63 and 0 <= ts < 2**63):
                raise ValueError('invalid counter')
            if not math.isfinite(value):
                raise ValueError('invalid value')
            with db:
                db.execute('INSERT OR IGNORE INTO samples VALUES (?,?,?,?,?,?)',
                           (node,boot,seq,ts,value,time.time_ns()))
        except (KeyError,ValueError,TypeError) as exc:
            print('reject:',exc,file=sys.stderr)
