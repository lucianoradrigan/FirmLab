#!/usr/bin/env python3
"""Produce DIDACTIC (synthetic) MQTT messages to check the PC visualizer."""
import argparse
import json
import math
import time
import paho.mqtt.client as mqtt

parser = argparse.ArgumentParser()
parser.add_argument('--host', default='127.0.0.1')
parser.add_argument('--port', type=int, default=1883)
parser.add_argument('--topic', default='esp32/vibracion')
parser.add_argument('--dry-run', action='store_true')
parser.add_argument('--count', type=int, default=20)
args = parser.parse_args()

client = None
if not args.dry_run:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.connect(args.host, args.port)
    client.loop_start()

try:
    for i in range(args.count):
        fs, n, peak_bin = 200.0, 256, 24
        data = dict(fs=fs, df=fs/n, n=n,
                    rms_x=0.12 + 0.01*math.sin(i/4), rms_y=0.08,
                    rms_z=0.15, fft=[0.40 if k == peak_bin else 0.005 for k in range(n//2)])
        payload = json.dumps(data)
        if args.dry_run:
            print(payload)
        else:
            client.publish(args.topic, payload, qos=0)
            time.sleep(0.08)
finally:
    if client is not None:
        client.loop_stop()
        client.disconnect()
