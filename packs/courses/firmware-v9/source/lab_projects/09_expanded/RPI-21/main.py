import csv
import time
from gpiozero import OutputDevice

MARKER_GPIO = 17  # BCM; alternative 22
PERIOD_NS = 10_000_000
N = 1000
with OutputDevice(MARKER_GPIO, initial_value=False) as marker, open(
        'timing.csv', 'w', newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['seq','scheduled_ns','actual_ns','lateness_ns','skipped'])
    deadline = time.monotonic_ns() + PERIOD_NS
    seq = 0
    while seq < N:
        remaining = deadline - time.monotonic_ns()
        if remaining > 0:
            time.sleep(remaining / 1e9)
        now = time.monotonic_ns()
        skipped = max(0, (now - deadline) // PERIOD_NS)
        marker.toggle()
        writer.writerow([seq, deadline, now, now-deadline, skipped])
        seq += 1 + skipped
        deadline += (1 + skipped) * PERIOD_NS
