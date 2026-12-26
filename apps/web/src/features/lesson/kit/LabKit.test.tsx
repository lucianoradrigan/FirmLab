import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LabKit } from "./LabKit";

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const show = (id: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LabKit id={id} title="Lab" />
    </QueryClientProvider>,
  );

describe("LabKit", () => {
  it("gives the questions, the data and the fault, and keeps the answers for teacher mode", async () => {
    show("POT-03");
    expect(await screen.findByText(/Name the three stages/)).toBeTruthy();
    expect(screen.getByText(/pending|waiting for a teacher/)).toBeTruthy();
    expect(screen.queryByText(/COLD_BACK_MV/)).toBeNull();
    expect(screen.getByRole("table", { name: "Rubric" }).querySelectorAll("tbody tr")).toHaveLength(4);
    fireEvent.click(screen.getByRole("switch", { name: "Show the answers" }));
    expect(screen.getByText(/COLD_BACK_MV/)).toBeTruthy();
    expect(screen.getByText(/from 90 to 120 minutes/)).toBeTruthy();
  });

  it("gives the clues one at a time", async () => {
    show("SYS-03");
    const button = await screen.findByRole("button", { name: "See clue 1 of 3" });
    expect(screen.queryByText(/MS1, MS2 and MS3/)).toBeNull();
    fireEvent.click(button);
    expect(screen.getByText(/Exactly half, always/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See clue 2 of 3" }));
    fireEvent.click(screen.getByRole("button", { name: "See clue 3 of 3" }));
    expect(screen.getByText(/MS1, MS2 and MS3/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /See clue/ })).toBeNull();
  });
});
