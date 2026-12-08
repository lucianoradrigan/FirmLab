import json
import socket
import struct

MAX_LEN = 4096

def read_exact(conn, n):
    data = bytearray()
    while len(data) < n:
        part = conn.recv(n - len(data))
        if not part:
            raise EOFError('peer closed mid-frame')
        data.extend(part)
    return bytes(data)

with socket.socket() as server:
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(('127.0.0.1', 9001))
    server.listen(4)
    while True:
        conn, peer = server.accept()
        with conn:
            conn.settimeout(2)
            try:
                size = struct.unpack('!I', read_exact(conn,4))[0]
                if not 1 <= size <= MAX_LEN:
                    raise ValueError('bad length')
                obj = json.loads(read_exact(conn,size))
                if not isinstance(obj, dict):
                    raise ValueError('expected object')
                print(obj)
                conn.sendall(b'OK\n')
            except (OSError, EOFError, ValueError) as exc:
                print('rejected:', exc)
