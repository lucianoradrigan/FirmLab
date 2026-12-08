# Etapa 14.3: a stand-in for spidev (py-spidev) in the browser, written here, not copied: SpiDev
# with open/xfer/xfer2/close on FirmLab's SPI models (an MCP3008 on SPI0 CE0 and CE1).
import _firmlab


class SpiDev:
    def __init__(self, bus=None, device=None):
        self.bus = None
        self.device = None
        self.max_speed_hz = 500000
        self.mode = 0
        self.bits_per_word = 8
        if bus is not None and device is not None:
            self.open(bus, device)

    def open(self, bus, device):
        if bus != 0 or device not in (0, 1):
            raise FileNotFoundError(2, f"No such file or directory: '/dev/spidev{bus}.{device}'")
        self.bus = bus
        self.device = device

    def close(self):
        self.bus = None
        self.device = None

    def xfer2(self, values, *args):
        if self.bus is None:
            raise OSError(9, "Bad file descriptor")
        return list(_firmlab.spi(self.bus, self.device, list(values)).to_py())

    xfer = xfer2
    xfer3 = xfer2

    def readbytes(self, n):
        return self.xfer2([0] * n)

    def writebytes(self, values):
        self.xfer2(values)
