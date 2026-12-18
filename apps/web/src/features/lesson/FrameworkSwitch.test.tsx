import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResolvedLesson } from "@/domain/lesson";
import { settingsStore } from "@/features/settings/settings-store";
import { getBoard } from "@/platform/board-registry";
import { BoardContext } from "@/platform/use-board";
import { FrameworkSwitch } from "./FrameworkSwitch";

// The emulator panel talks to the runner: here it only says what it would load.
vi.mock("@/features/emulator/RunMode", () => ({
  LazyEmulatorPanel: ({ board, lab }: { board: string; lab: string }) => <p data-testid="panel">{`${board} ${lab}`}</p>,
}));

const lesson = (id: string, track: string) => ({ id, track }) as unknown as ResolvedLesson;

function show(id: string, track: string, boardId: string) {
  const board = getBoard(boardId);
  if (!board) throw new Error(boardId);
  return render(
    <MemoryRouter>
      <BoardContext value={board}>
        <FrameworkSwitch lesson={lesson(id, track)} />
      </BoardContext>
    </MemoryRouter>,
  );
}

afterEach(() => act(() => settingsStore.reset()));

describe("FrameworkSwitch (Etapa 22)", () => {
  it("is not there for a lab with one framework (the Uno's)", () => {
    const { container } = show("UNO-01", "arduino", "arduino-uno-r3");
    expect(container.innerHTML).toBe("");
  });

  it("starts on the lesson's own framework and shows nothing else", () => {
    show("ST-26", "stm32", "nucleo-g474re");
    const group = screen.getByRole("group", { name: "Framework" });
    expect(group.querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /STM32 HAL/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("panel")).toBeNull();
  });

  it("switches to the STM32duino variant, with its notes and the runner panel, and remembers it per board", async () => {
    show("ST-26", "stm32", "nucleo-g474re");
    await userEvent.click(screen.getByRole("button", { name: /STM32duino/ }));
    expect(screen.getByRole("button", { name: /STM32duino/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("panel").textContent).toBe("nucleo-g474re STA-03");
    expect(screen.getByText(/USART2/)).toBeTruthy();
    expect(screen.getByText(/3.3 V logic/)).toBeTruthy();
    expect(settingsStore.get().frameworks).toEqual({ "nucleo-g474re": "stm32-arduino" });
  });

  it("links to the paired lesson when the variant is a lesson, not a runner lab", async () => {
    show("01", "intro", "esp32-s3-devkitc1");
    await userEvent.click(screen.getByRole("button", { name: /ESP-IDF/ }));
    expect(screen.getByRole("link", { name: "Open lesson ESP-21" }).getAttribute("href")).toBe("/lessons/ESP-21");
    expect(screen.getByText(/not yet built by a check/)).toBeTruthy();
  });
});
