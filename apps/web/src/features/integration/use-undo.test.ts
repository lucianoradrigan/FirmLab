import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STEP_PAUSE, useUndo } from "./use-undo";

afterEach(() => vi.useRealTimers());

describe("undo and redo (Etapa 26.4)", () => {
  it("goes back and forward through the changes, and a new change forgets what was ahead", () => {
    const { result } = renderHook(() => useUndo<number>("p1"));
    act(() => result.current.record(1));
    act(() => result.current.record(2));
    let to: number | undefined;
    act(() => {
      to = result.current.undo(3);
    });
    expect(to).toBe(2);
    act(() => {
      to = result.current.undo(2);
    });
    expect(to).toBe(1);
    expect(result.current.canUndo).toBe(false);
    act(() => {
      to = result.current.redo(1);
    });
    expect(to).toBe(2);
    act(() => result.current.record(2));
    expect(result.current.canRedo).toBe(false);
  });

  it("makes typing one step per pause, and starts over for another project", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ id }) => useUndo<string>(id), { initialProps: { id: "p1" } });
    act(() => result.current.record("", "name"));
    act(() => result.current.record("a", "name"));
    act(() => result.current.record("ab", "name"));
    let to: string | undefined;
    act(() => {
      to = result.current.undo("abc");
    });
    expect(to).toBe("");
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.record("x", "name"));
    vi.advanceTimersByTime(STEP_PAUSE + 1);
    act(() => result.current.record("xy", "name"));
    expect(result.current.canUndo).toBe(true);
    rerender({ id: "p2" });
    expect(result.current.canUndo).toBe(false);
  });
});
