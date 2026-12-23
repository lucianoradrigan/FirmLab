import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimeBar, type TimeBarProps, type TimeReading } from "./TimeBar";

// Línea T, T1.4: the bar that pauses, slows down and goes back.
const ALL = { pause: true, rate: { min: 0.1, max: 4 } };

function bar(over: Partial<TimeBarProps> = {}, reading: TimeReading = { from: 0, to: 20_000, at: 20_000, live: true }) {
  const props: TimeBarProps = { capabilities: ALL, running: true, rate: 1, achieved: 1, read: () => reading, onRate: vi.fn(), onSeek: vi.fn(), onLive: vi.fn(), ...over };
  render(<TimeBar {...props} />);
  return props;
}

describe("TimeBar", () => {
  it("pauses and changes speed from the keyboard, and shows the speed reached next to the one asked", async () => {
    const p = bar({ rate: 4, achieved: 2.7 });
    expect(screen.getByText("asked 4× · reached 2.7×")).toBeTruthy();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(p.onRate).toHaveBeenCalledWith(0);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Speed" }), "0.1");
    expect(p.onRate).toHaveBeenCalledWith(0.1);
  });

  it("resumes at the speed it had", async () => {
    const props: TimeBarProps = { capabilities: ALL, running: true, rate: 0.25, achieved: null, read: () => ({ from: 0, to: 5, at: 5, live: true }), onRate: vi.fn(), onSeek: vi.fn(), onLive: vi.fn() };
    const { rerender } = render(<TimeBar {...props} />);
    rerender(<TimeBar {...props} rate={0} />);
    expect(screen.getByText(/The program is paused/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(props.onRate).toHaveBeenCalledWith(0.25);
  });

  it("goes back with the slider", () => {
    const p = bar({}, { from: 1000, to: 21_000, at: 21_000, live: true });
    const slider = screen.getByRole("slider", { name: "Go back" });
    expect(slider.getAttribute("aria-valuetext")).toBe("Live");
    fireEvent.change(slider, { target: { value: "-5000" } });
    expect(p.onSeek).toHaveBeenCalledWith(16_000);
  });

  it("comes back to the present at the slider's end", () => {
    const p = bar({}, { from: 0, to: 20_000, at: 5000, live: false });
    fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });
    expect(p.onLive).toHaveBeenCalled();
  });

  it("says that the past is a recording, and whether the program goes on", () => {
    bar({}, { from: 0, to: 20_000, at: 16_800, live: false });
    expect(screen.getByRole("status").textContent).toMatch(/Looking at the past.*3\.2 s ago.*keeps running.*does not undo the program/);
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("3.2 s ago");
  });

  it("without the capability there is no control, and it says why", () => {
    bar({ capabilities: { pause: false, rate: null } });
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText(/cannot be paused or slowed down here/)).toBeTruthy();
  });
});
