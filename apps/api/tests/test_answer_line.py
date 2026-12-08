"""Etapa 12.6: PhD Radrigan's line: slots, first come first served, places, a full line, leaving."""
import asyncio

from embedded_ia_api.assistant import answer_line


async def _until_turn(line: answer_line.Line, ticket: int, seen: list[int]) -> None:
    async for position in line.wait(ticket):
        seen.append(position)


def test_answers_in_order_and_tells_each_their_place():
    async def scenario():
        line = answer_line.Line(slots=1, queue=3)
        first, second, third = line.join(), line.join(), line.join()
        await _until_turn(line, first, [])  # free: no place to tell
        seen2: list[int] = []
        seen3: list[int] = []
        waiting2 = asyncio.create_task(_until_turn(line, second, seen2))
        waiting3 = asyncio.create_task(_until_turn(line, third, seen3))
        await asyncio.sleep(0.05)
        assert seen2 == [1] and seen3 == [2]
        await line.leave(first)
        await asyncio.wait_for(waiting2, 1)
        await asyncio.sleep(0.05)
        assert seen3 == [2, 1] and not waiting3.done()
        await line.leave(second)
        await asyncio.wait_for(waiting3, 1)
        await line.leave(third)
        assert not line.active and not line.waiting

    asyncio.run(scenario())


def test_a_full_line_says_busy_at_once():
    line = answer_line.Line(slots=1, queue=1)
    assert line.join() is not None and line.join() is not None
    assert line.join() is None


def test_more_slots_answer_together():
    async def scenario():
        line = answer_line.Line(slots=2, queue=0)
        a, b = line.join(), line.join()
        await _until_turn(line, a, [])
        await _until_turn(line, b, [])
        assert line.active == {a, b}
        assert line.join() is None

    asyncio.run(scenario())


def test_a_student_who_leaves_while_waiting_frees_their_place():
    async def scenario():
        line = answer_line.Line(slots=1, queue=2)
        first, second = line.join(), line.join()
        await _until_turn(line, first, [])
        waiting = asyncio.create_task(_until_turn(line, second, []))
        await asyncio.sleep(0.05)
        waiting.cancel()
        await line.leave(second)
        assert line.waiting == []

    asyncio.run(scenario())


def test_a_ticket_never_claimed_does_not_block_the_line(monkeypatch):
    async def scenario():
        line = answer_line.Line(slots=1, queue=3)
        first = line.join()
        await _until_turn(line, first, [])
        ghost = line.join()  # its stream never starts
        third = line.join()
        monkeypatch.setattr(answer_line, "UNCLAIMED_SECONDS", 0.0)
        await line.leave(first)
        await asyncio.wait_for(_until_turn(line, third, []), 1)
        assert ghost not in line.waiting and third in line.active

    asyncio.run(scenario())
