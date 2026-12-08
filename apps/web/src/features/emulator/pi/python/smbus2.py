# Etapa 14.3: a stand-in for smbus2 (https://pypi.org/project/smbus2/) in the browser, written
# here, not copied: the calls the course's labs make, on the I²C bus of FirmLab's sensor models
# (packages/sim-core/src/sensors). A device that does not answer raises OSError, as on the Pi.
import _firmlab


class i2c_msg:
    """One message of a combined transaction (i2c_rdwr): a write of bytes, or a read of n."""

    def __init__(self, addr, flags, data, length):
        self.addr = addr
        self.flags = flags
        self.buf = list(data)
        self.len = length

    @classmethod
    def write(cls, address, buf):
        data = list(buf.encode() if isinstance(buf, str) else buf)
        return cls(address, 0, data, len(data))

    @classmethod
    def read(cls, address, length):
        return cls(address, 1, [0] * length, length)

    def __iter__(self):
        return iter(self.buf[: self.len])

    def __len__(self):
        return self.len

    def __bytes__(self):
        return bytes(self.buf[: self.len])


def _transfer(addr, write, read_len):
    reply = _firmlab.i2c(addr, list(write), read_len)
    if reply is None:
        raise OSError(121, "Remote I/O error")
    return list(reply.to_py())


class SMBus:
    def __init__(self, bus=None, force=False):
        self.bus = bus
        if bus is not None:
            self.open(bus)

    def open(self, bus):
        if bus != 1:
            raise FileNotFoundError(2, f"No such file or directory: '/dev/i2c-{bus}'")
        self.bus = bus

    def close(self):
        self.bus = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    def i2c_rdwr(self, *msgs):
        pending = []
        for msg in msgs:
            if msg.flags & 1:
                msg.buf = _transfer(msg.addr, pending, msg.len)
                pending = []
            else:
                pending = msg.buf[: msg.len]
                if msg is msgs[-1] or msgs[msgs.index(msg) + 1].addr != msg.addr:
                    _transfer(msg.addr, pending, 0)
                    pending = []

    def read_byte_data(self, addr, register, force=None):
        return _transfer(addr, [register], 1)[0]

    def write_byte_data(self, addr, register, value, force=None):
        _transfer(addr, [register, value], 0)

    def read_word_data(self, addr, register, force=None):
        lo, hi = _transfer(addr, [register], 2)
        return lo | (hi << 8)

    def write_word_data(self, addr, register, value, force=None):
        _transfer(addr, [register, value & 0xFF, (value >> 8) & 0xFF], 0)

    def read_i2c_block_data(self, addr, register, length, force=None):
        return _transfer(addr, [register], length)

    def write_i2c_block_data(self, addr, register, data, force=None):
        _transfer(addr, [register, *data], 0)

    def read_byte(self, addr, force=None):
        return _transfer(addr, [], 1)[0]

    def write_byte(self, addr, value, force=None):
        _transfer(addr, [value], 0)
