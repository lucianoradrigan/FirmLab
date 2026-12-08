import time
import spidev

SPI_DEVICE = 0  # CE0; alternative 1 (CE1)
ADC_CHANNEL = 0  # MCP3008 channel, not Pi GPIO
VREF = 3.3  # replace with measured reference
spi = spidev.SpiDev()
spi.open(0, SPI_DEVICE)
spi.max_speed_hz = 500_000
spi.mode = 0

def read_code(channel):
    if not 0 <= channel <= 7:
        raise ValueError('invalid channel')
    rx = spi.xfer2([1, (8 | channel) << 4, 0])
    return ((rx[1] & 3) << 8) | rx[2]

try:
    for _ in range(100):
        samples = [read_code(ADC_CHANNEL) for _ in range(16)]
        mean = sum(samples) / len(samples)
        print(f'{mean:.2f},{mean * VREF / 1024:.4f}')
        time.sleep(0.1)
finally:
    spi.close()
