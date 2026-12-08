# Bounded TCP receiver with length-prefixed messages

Build an explicit application framing protocol; reject oversized or truncated records. Demonstrate local operation before connecting an embedded node.

Hardware:
- Transport: Loopback 127.0.0.1, port 9001
- Format: 4-byte big-endian unsigned length followed by UTF-8 JSON, 1 to 4096 bytes
- Security: Local lab only; remote deployment requires authentication, TLS and firewall policy

Steps:
1. Save main.py, start it in one terminal and run the client command in another.
2. Send a normal frame, then try a truncated frame.
3. Observe that recv may return fewer bytes than requested.
4. Extend the deployment only after choosing a network security model.

python3 main.py
# Another terminal:
python3 -c 'import socket,struct; p=b"{}"; s=socket.create_connection(("127.0.0.1",9001)); s.sendall(struct.pack("!I",len(p))+p); print(s.recv(20))' 

Send a valid object and verify OK. Send a length of 5000 without payload and confirm rejection. Split a message into two sends and verify it is still decoded.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.
