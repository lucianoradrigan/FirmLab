import csv
import time
from smbus2 import SMBus, i2c_msg

I2C_BUS = 1  # alternative: verified overlay bus
ADDR = 0x48

def read_temp(bus):
    select = i2c_msg.write(ADDR, [0x00])
    reply = i2c_msg.read(ADDR, 2)
    bus.i2c_rdwr(select, reply)
    b0, b1 = list(reply)
    code = ((b0 << 8) | b1) >> 4
    if code & 0x800:
        code -= 0x1000
    return code * 0.0625

with SMBus(I2C_BUS) as bus, open('temp.csv','w',newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['mono_ns','temperature_c','valid'])
    for _ in range(60):
        t = time.monotonic_ns()
        try:
            writer.writerow([t, read_temp(bus), 1])
        except OSError:
            writer.writerow([t, '', 0])
        f.flush()
        time.sleep(1)
