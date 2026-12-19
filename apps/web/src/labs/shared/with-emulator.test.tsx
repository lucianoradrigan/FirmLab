import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ResolvedLesson } from "@/domain/lesson";
import { rfidLab, withEmulator } from "./with-emulator";

vi.mock("@/features/emulator/RunMode", async (original) => ({
  ...(await original<object>()),
  LazyEmulatorPanel: ({ board, lab }: { board: string; lab: string }) => <p>{`panel ${board} ${lab}`}</p>,
}));

describe("withEmulator (Etapa 27.4)", () => {
  const Preview = () => <p>simulated preview</p>;
  const Run = withEmulator(Preview, rfidLab);
  const lesson = { id: "R3" } as ResolvedLesson;

  it("keeps the preview as it was, and runs the lesson's lab in QEMU when emulated", async () => {
    render(<Run lesson={lesson} />);
    // The switch's strings load with the emulator namespace (Suspense).
    await userEvent.click(await screen.findByRole("button", { name: "Emulated" }));
    expect(screen.getByText("panel esp32-s3-devkitc1 rfid-lab-r3")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Simulated" }));
    expect(screen.getByText("simulated preview")).toBeTruthy();
  });

  it("leaves a panel inside the lesson without the switch", () => {
    render(<Run lesson={lesson} panel={{ widget: "rfid" } as never} />);
    expect(screen.queryByRole("button", { name: "Emulated" })).toBeNull();
    expect(screen.getByText("simulated preview")).toBeTruthy();
  });
});
