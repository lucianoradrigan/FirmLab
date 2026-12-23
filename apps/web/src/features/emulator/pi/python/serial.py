# Línea T, T3.6: a stand-in for pyserial (https://pypi.org/project/pyserial/, API of 3.5) in the
# browser, written here, not copied: the part of serial.Serial the courses use. The port is the Pi's
# header UART (/dev/serial0: GPIO14 TX, GPIO15 RX) or the USB port of a linked board
# (/dev/ttyACM0). What the page wires to it, another running board, is at the other end; with
# nothing there, what is written is lost and a read ends by its timeout, as on a loose wire.
import time

import _firmlab

__version__ = "3.5"

PARITY_NONE, PARITY_EVEN, PARITY_ODD, PARITY_MARK, PARITY_SPACE = "N", "E", "O", "M", "S"
STOPBITS_ONE, STOPBITS_ONE_POINT_FIVE, STOPBITS_TWO = 1, 1.5, 2
FIVEBITS, SIXBITS, SEVENBITS, EIGHTBITS = 5, 6, 7, 8

# How long a blocked read sleeps between looks, in seconds.
_LOOK = 0.002
_PORTS = {
    "/dev/serial0": "serial0",
    "/dev/ttyAMA0": "serial0",
    "/dev/ttyS0": "serial0",
    "/dev/ttyACM0": "usb0",
    "/dev/ttyUSB0": "usb0",
}
_PARITY = {"N": "none", "E": "even", "O": "odd"}


class SerialException(IOError):
    """The port cannot be opened, or something went wrong with it."""


class SerialTimeoutException(SerialException):
    """A write took too long. Here a write never waits, so nothing raises it."""


class PortNotOpenError(SerialException):
    def __init__(self):
        super().__init__("Attempting to use a port that is not open")


portNotOpenError = PortNotOpenError()


class Serial:
    def __init__(
        self,
        port=None,
        baudrate=9600,
        bytesize=EIGHTBITS,
        parity=PARITY_NONE,
        stopbits=STOPBITS_ONE,
        timeout=None,
        xonxoff=False,
        rtscts=False,
        write_timeout=None,
        dsrdtr=False,
        inter_byte_timeout=None,
        exclusive=None,
    ):
        self.is_open = False
        self.timeout = timeout
        self.write_timeout = write_timeout
        self.inter_byte_timeout = inter_byte_timeout
        self._baudrate, self._bytesize, self._parity, self._stopbits = 9600, 8, "N", 1
        self.baudrate, self.bytesize, self.parity, self.stopbits = baudrate, bytesize, parity, stopbits
        self.port = port
        if port is not None:
            self.open()

    # ------------------------------------------------------------ the port's format
    def _set(self, name, value, allowed):
        if value not in allowed:
            raise ValueError(f"Not a valid {name}: {value!r}")
        setattr(self, f"_{name}", value)
        if self.is_open:
            self._configure()

    @property
    def baudrate(self):
        return self._baudrate

    @baudrate.setter
    def baudrate(self, value):
        value = int(value)
        if value <= 0:
            raise ValueError(f"Not a valid baudrate: {value!r}")
        self._baudrate = value
        if self.is_open:
            self._configure()

    bytesize = property(lambda s: s._bytesize, lambda s, v: s._set("bytesize", v, (5, 6, 7, 8)))
    parity = property(lambda s: s._parity, lambda s, v: s._set("parity", v, tuple(_PARITY)))
    stopbits = property(lambda s: s._stopbits, lambda s, v: s._set("stopbits", v, (1, 2)))

    @property
    def name(self):
        return self.port

    def _configure(self):
        _firmlab.uart_config(self._id, self._baudrate, self._bytesize, _PARITY[self._parity], int(self._stopbits))

    def open(self):
        if self.port is None:
            raise SerialException("Port must be configured before it can be used.")
        if self.is_open:
            raise SerialException("Port is already open.")
        self._id = _PORTS.get(self.port)
        if self._id is None or not _firmlab.uart_exists(self._id):
            raise SerialException(
                2, f"could not open port {self.port}: [Errno 2] No such file or directory: '{self.port}'"
            )
        self.is_open = True
        self._configure()
        self.reset_input_buffer()

    def close(self):
        self.is_open = False

    def __enter__(self):
        if self.port is not None and not self.is_open:
            self.open()
        return self

    def __exit__(self, *exc):
        self.close()

    def _check(self):
        if not self.is_open:
            raise PortNotOpenError()

    # ------------------------------------------------------------ reading
    @property
    def in_waiting(self):
        self._check()
        # Lets what the page has for the port come in, as a loop on in_waiting expects.
        from firmlab_pi import _maybe_yield

        _maybe_yield()
        return _firmlab.uart_waiting(self._id)

    def inWaiting(self):
        return self.in_waiting

    def _take(self, size):
        return bytes(_firmlab.uart_read(self._id, size).to_py())

    def read(self, size=1):
        """Up to `size` bytes: fewer, or none, when the timeout ends first."""
        self._check()
        out = bytearray()
        end = None if self.timeout is None else time.monotonic() + self.timeout
        while len(out) < size:
            got = self._take(size - len(out))
            out += got
            if len(out) >= size or (end is not None and time.monotonic() >= end):
                break
            if not got:
                time.sleep(_LOOK)
                self._check()
        return bytes(out)

    def read_until(self, expected=b"\n", size=None):
        out = bytearray()
        end = None if self.timeout is None else time.monotonic() + self.timeout
        self._check()
        while size is None or len(out) < size:
            got = self._take(1)
            if got:
                out += got
                if out.endswith(expected):
                    break
            elif end is not None and time.monotonic() >= end:
                break
            else:
                time.sleep(_LOOK)
                self._check()
        return bytes(out)

    def readline(self, size=-1):
        return self.read_until(b"\n", None if size is None or size < 0 else size)

    def readlines(self, hint=-1):
        lines = []
        while line := self.readline():
            lines.append(line)
        return lines

    def read_all(self):
        return self.read(self.in_waiting)

    def readinto(self, buffer):
        data = self.read(len(buffer))
        buffer[: len(data)] = data
        return len(data)

    def __iter__(self):
        return self

    def __next__(self):
        line = self.readline()
        if not line:
            raise StopIteration
        return line

    # ------------------------------------------------------------ writing
    def write(self, data):
        self._check()
        if isinstance(data, str):
            raise TypeError(f"unicode strings are not supported, please encode to bytes: {data!r}")
        data = bytes(data)
        _firmlab.uart_write(self._id, list(data))
        self._sent = len(data)
        return len(data)

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def flush(self):
        """Waits what the last write takes on the line."""
        self._check()
        bits = 1 + self._bytesize + (self._parity != "N") + self._stopbits
        time.sleep(getattr(self, "_sent", 0) * bits / self._baudrate)
        self._sent = 0

    def reset_input_buffer(self):
        self._check()
        _firmlab.uart_read(self._id, 1 << 20)

    def reset_output_buffer(self):
        self._check()

    flushInput = reset_input_buffer
    flushOutput = reset_output_buffer

    def readable(self):
        return True

    def writable(self):
        return True

    def isOpen(self):
        return self.is_open

    def __repr__(self):
        return (
            f"Serial<id=0x{id(self):x}, open={self.is_open}>(port={self.port!r}, baudrate={self._baudrate}, "
            f"bytesize={self._bytesize}, parity={self._parity!r}, stopbits={self._stopbits}, timeout={self.timeout})"
        )
