import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OwnChip } from "./OwnChip";

// Línea P, P7.1: the page says what is wrong with a table, and offers to run only a good one.
describe("a chip of one's own", () => {
  beforeEach(() => localStorage.clear());
  it("starts from a good example and lists its registers", async () => {
    render(<OwnChip />);
    expect(await screen.findByText(/The table is fine: Level of a tank/)).toBeTruthy();
    for (const name of ["ID", "CTRL", "LEVEL", "TEMP", "LIMIT"]) expect(screen.getByRole("rowheader", { name })).toBeTruthy();
    expect(screen.getByLabelText("Water level")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
  });
  it("says what to fix, and does not run it", async () => {
    render(<OwnChip />);
    const box = await screen.findByLabelText<HTMLTextAreaElement>("Table of registers, in JSON");
    fireEvent.change(box, { target: { value: box.value.replace('"0x2A"', '"0x7F"') } });
    expect(screen.getByText("The address 0x7F is no good: it goes from 0x08 to 0x77.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
    fireEvent.change(box, { target: { value: "{" } });
    expect(screen.getByText(/It is not JSON/)).toBeTruthy();
    fireEvent.change(box, { target: { value: "x".repeat(20_000) } });
    expect(screen.getByText(/It is too long/)).toBeTruthy();
  });
});
