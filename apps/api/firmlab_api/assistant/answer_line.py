"""The line for PhD Radrigan's answers (Etapa 12.6): `slots` answers at a time, up to `queue` more
waiting, first come first served, each told their place while it changes.

    ticket = line.join()            # None: the line is full ("busy" at once)
    async for position in line.wait(ticket):
        ...                         # 1 = next; yielded when it changes, and every few seconds
    ...answer...
    await line.leave(ticket)        # always (answered, failed or the student left)
"""
from __future__ import annotations

import asyncio
import itertools
import time
from collections.abc import AsyncIterator

# A student's place is repeated this often while it does not change: the stream stays alive
# through proxies, and a place that was lost in a missed wake-up is caught again.
REMIND_SECONDS = 5.0
# A ticket whose stream never started (the student left before it did) would hold the line for
# everyone behind it: it is dropped after this long.
UNCLAIMED_SECONDS = 10.0


class Line:
    def __init__(self, slots: int, queue: int) -> None:
        self.slots = slots
        self.queue = queue
        self.active: set[int] = set()
        self.waiting: list[int] = []
        self._joined: dict[int, float] = {}
        self._claimed: set[int] = set()
        self._tickets = itertools.count(1)
        self._changed = asyncio.Event()

    def join(self) -> int | None:
        """A ticket, or None when every slot is busy and the line is full."""
        self._drop_unclaimed()
        if len(self.active) + len(self.waiting) >= self.slots + self.queue:
            return None
        ticket = next(self._tickets)
        self.waiting.append(ticket)
        self._joined[ticket] = time.monotonic()
        return ticket

    def _drop_unclaimed(self) -> None:
        now = time.monotonic()
        stale = [t for t in self.waiting if t not in self._claimed and now - self._joined.get(t, now) >= UNCLAIMED_SECONDS]
        for ticket in stale:
            self.waiting.remove(ticket)
            self._joined.pop(ticket, None)
        if stale:
            self._wake()

    def _try_enter(self, ticket: int) -> bool:
        if len(self.active) < self.slots and self.waiting and self.waiting[0] == ticket:
            self.waiting.pop(0)
            self.active.add(ticket)
            self._wake()
            return True
        return False

    async def wait(self, ticket: int) -> AsyncIterator[int]:
        """Yields the ticket's place (1 = next) until its turn comes; yields nothing if it is free now."""
        self._claimed.add(ticket)
        last = None
        while True:
            self._drop_unclaimed()
            if self._try_enter(ticket):
                return
            position = self.waiting.index(ticket) + 1
            if position != last:
                last = position
                yield position
            changed = self._changed
            try:
                await asyncio.wait_for(changed.wait(), REMIND_SECONDS)
            except TimeoutError:
                last = None  # say it again: keeps the stream alive

    async def leave(self, ticket: int) -> None:
        self.active.discard(ticket)
        self._claimed.discard(ticket)
        self._joined.pop(ticket, None)
        if ticket in self.waiting:
            self.waiting.remove(ticket)
        self._wake()

    def _wake(self) -> None:
        # Everyone waiting re-reads the line; a fresh event for the next change.
        self._changed.set()
        self._changed = asyncio.Event()
