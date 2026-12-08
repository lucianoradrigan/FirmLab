"""Read Linux Classical CAN frames from a configured SocketCAN interface."""
import argparse
import socket
import sqlite3
import struct
import time

FRAME = struct.Struct("=IB3x8s")
MASK = 0x1FFFFFFF
FLAGS = 0xE0000000  # EFF, RTR, ERR

def decode(packet):
    if len(packet) != FRAME.size:
        raise ValueError("not a classical CAN frame")
    can_id, length, payload = FRAME.unpack(packet)
    if can_id & FLAGS or can_id > 0x7FF or length > 8:
        return None
    if can_id != 0x123 or length != 2:
        return None
    return int.from_bytes(payload[:2], "little")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("interface")
    ap.add_argument("--db", default="can.db")
    args = ap.parse_args()
    with sqlite3.connect(args.db, timeout=2) as db:
        db.execute("CREATE TABLE IF NOT EXISTS frames "
                   "(received_ns INTEGER, value INTEGER)")
        db.commit()
        with socket.socket(socket.PF_CAN, socket.SOCK_RAW,
                           socket.CAN_RAW) as bus:
            bus.bind((args.interface,))
            bus.settimeout(2)
            while True:
                try:
                    packet = bus.recv(FRAME.size)
                except socket.timeout:
                    print("No frames in 2 s", flush=True)
                    continue
                value = decode(packet)
                if value is None:
                    continue
                db.execute("INSERT INTO frames VALUES (?,?)",
                           (time.time_ns(), value))
                db.commit()
                print(value, flush=True)

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
