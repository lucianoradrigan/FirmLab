import { diagnoseUart } from "@firmlab/sim-core/diagnosis";
import { EIGHT_N_ONE } from "@firmlab/sim-core/serial";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screenContext } from "@/features/assistant/screen-context";
import { Diagnoses } from "./Diagnoses";
import { MotorDiagnosis } from "./MotorDiagnosis";

const speeds = diagnoseUart({ names: ["Uno", "Pi 5"], a: EIGHT_N_ONE(9600), b: EIGHT_N_ONE(115200) });

describe("the findings on the page (Línea T, T5.2 and T5.3)", () => {
  afterEach(() => vi.useRealTimers());
  it("are said in words, told to the tutor, and taken back when the view goes away", () => {
    const { unmount } = render(<Diagnoses list={speeds} />);
    expect(screen.getByRole("listitem").textContent).toContain("Uno sends at 9,600 (8N1) and Pi 5 listens at 115,200 (8N1)");
    expect(screenContext.get().diagnosis).toContain("uart-baud-mismatch baudA=9600");
    unmount();
    expect(screenContext.get().diagnosis).toBe("");
  });
  it("quiet: only the tutor; two views add up", () => {
    render(
      <>
        <Diagnoses quiet list={speeds} />
        <Diagnoses quiet list={[{ code: "motor-standby", names: ["Motor"], evidence: {} }]} />
      </>,
    );
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screenContext.get().diagnosis.match(/^\d\./gm)).toEqual(["1.", "2."]);
  });
  it("a motor asleep is said after a while, and not if it ever turned", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const { rerender } = render(<MotorDiagnosis name="Motor" blocked="standby" driven={false} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("listitem")).toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByRole("listitem").textContent).toContain("STBY");
    rerender(<MotorDiagnosis name="Motor" blocked={null} driven />);
    act(() => void vi.advanceTimersByTime(3000));
    rerender(<MotorDiagnosis name="Motor" blocked="standby" driven={false} />);
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});
