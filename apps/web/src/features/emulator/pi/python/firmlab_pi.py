# Etapa 14.3: the Raspberry Pi in the browser, level 1. Runs in Pyodide before the student's
# program: gpiozero gets a mock pin factory (gpiozero.pins.mock, "Mock pins" in its API docs)
# whose pins report to the page, time.sleep lets the page's messages in, and sys.stdin reads
# what the student types in the console. A sleep lasts as long on the wall clock, and the pins
# change when the program says so. Etapa 18.5: time.monotonic() (and perf_counter) read the
# simulated clock (pi-board.ts PiClock), which moves with sleeps, with each I²C transaction's bus
# time and with the computing time between them, so the sensors' measured times show; the waits
# of this file keep the wall clock (_wall).
import sys
import time
import threading

import _firmlab
from pyodide.ffi import can_run_sync, run_sync

from gpiozero import Device
from gpiozero import threads as _threads
from gpiozero.mixins import HoldThread
from gpiozero.pins.mock import MockFactory, MockPWMPin

# The wall clock, for this file's own waits; the program's time.monotonic is the simulated one.
_wall = time.monotonic
# How often a loop that only reads inputs lets the page's messages in, in seconds.
_YIELD_EVERY = 0.02
_last_yield = _wall()
_levels = {}
_interrupted = False
# sys.monitoring tool for the loops (below); 4 is unassigned.
_LOOPS = 4


def _apply_inputs():
    """Applies the buttons pressed on the page since the last pause, in order."""
    for name, level in _firmlab.inputs().to_py():
        _levels[name] = level
        factory = Device.pin_factory
        for pin in list(factory.pins.values()):
            if pin.info.name == name and pin._function == "input":
                pin.drive_high() if level else pin.drive_low()


def _pause(seconds):
    """Waits on the wall clock while the page's messages come in (JSPI), then applies them."""
    global _last_yield, _interrupted
    if can_run_sync():
        run_sync(_firmlab.sleep(max(0.0, seconds) * 1000))
    else:
        # Without JSPI the browser cannot pause Python: wait here; inputs wait for the next pause.
        end = _wall() + seconds
        while _wall() < end:
            pass
    _last_yield = _wall()
    if _firmlab.stopping() and not _interrupted:
        # Stop on the page: end the program as Ctrl+C does on the Pi, once, so a `finally` or an
        # `except KeyboardInterrupt` runs to the end (if it loops on, the page cuts the worker).
        _interrupted = True
        sys.monitoring.set_events(_LOOPS, 0)
        raise KeyboardInterrupt
    _apply_inputs()


def _sleep(seconds):
    if seconds < 0:
        raise ValueError("sleep length must be non-negative")
    try:
        _pause(seconds)
    finally:
        _firmlab.slept(seconds)


def _monotonic():
    return _firmlab.now()


def _monotonic_ns():
    return int(_firmlab.now() * 1_000_000_000)


time.sleep = _sleep
time.monotonic = _monotonic
time.perf_counter = _monotonic
time.monotonic_ns = _monotonic_ns
time.perf_counter_ns = _monotonic_ns


def _maybe_yield():
    if _wall() - _last_yield >= _YIELD_EVERY:
        _pause(0)


def _wait(self, timeout=None):
    """threading.Event.wait without threads: pauses until the event is set or the time is up."""
    end = None if timeout is None else _wall() + timeout
    while not self.is_set():
        left = None if end is None else end - _wall()
        if left is not None and left <= 0:
            break
        _pause(0.01 if left is None else min(0.01, left))
    return self.is_set()


threading.Event.wait = _wait


# Etapa 15.3: a loop that never sleeps still lets the page's messages in (Stop above all), at most
# every _YIELD_EVERY: each backward jump (a loop's next turn) checks the clock. Forward jumps are
# switched off where they happen, so only loops pay.


def _on_jump(code, offset, destination):
    if destination >= offset:
        return sys.monitoring.DISABLE
    try:
        _maybe_yield()
    except KeyboardInterrupt:
        # Raised by a monitoring callback it would skip the loop's own try blocks (CPython): raise
        # it from the loop's next line instead, through a trace that runs once.
        frame = sys._getframe(1)
        frame.f_trace_lines = True
        frame.f_trace = _interrupt_here
        sys.settrace(_no_trace)


def _no_trace(frame, event, arg):
    return None


def _interrupt_here(frame, event, arg):
    if event != "line":
        return _interrupt_here
    frame.f_trace = None
    sys.settrace(None)
    raise KeyboardInterrupt


def _watch_loops():
    mon = sys.monitoring
    if mon.get_tool(_LOOPS) is None:
        mon.use_tool_id(_LOOPS, "firmlab")
        mon.register_callback(_LOOPS, mon.events.JUMP, _on_jump)
    mon.set_events(_LOOPS, mon.events.JUMP)


class BridgePin(MockPWMPin):
    """A mock pin that tells the page each time an output changes (and reads inputs fresh)."""

    def _report(self):
        if self._function != "output":
            return
        if self._frequency is not None:
            _firmlab.pin(self.info.name, "pwm", float(self._state), float(self._frequency))
        else:
            _firmlab.pin(self.info.name, "digital", 1.0 if self._state else 0.0, 0.0)

    def _change_state(self, value):
        changed = super()._change_state(value)
        if changed:
            self._report()
        return changed

    def _set_function(self, value):
        super()._set_function(value)
        self._report()

    def _set_frequency(self, value):
        super()._set_frequency(value)
        self._report()

    def _set_pull(self, value):
        super()._set_pull(value)
        # A button held on the page before the program set this pin up.
        level = _levels.get(self.info.name)
        if level is not None:
            self.drive_high() if level else self.drive_low()

    def _get_state(self):
        if self._function == "input":
            _maybe_yield()
        return super()._get_state()


def _start(self):
    # The thread that fires when_held: level 1 has no threads, so when_held never fires.
    if isinstance(self, HoldThread):
        return
    raise NotImplementedError(
        "This runs in the browser without threads (level 1): blink(), pulse(), source/values "
        "and when_held are not available. Use a loop with time.sleep() instead."
    )


_threads.GPIOThread.start = _start
_threads.GPIOThread.join = lambda self, timeout=None: None


class _Stdin:
    """sys.stdin: each line typed in the page's console, waiting for it."""

    encoding = "utf-8"

    def readline(self):
        while True:
            line = _firmlab.read_line()
            if line is not None:
                return line
            _pause(0.05)

    def __iter__(self):
        return self

    def __next__(self):
        return self.readline()

    def read(self, size=-1):
        return self.readline()

    def isatty(self):
        return False


sys.stdin = _Stdin()


def setup(revision):
    """A fresh mock factory for the board (its revision code picks gpiozero's header map)."""
    Device.pin_factory = MockFactory(revision=revision, pin_class=BridgePin)
    _watch_loops()
