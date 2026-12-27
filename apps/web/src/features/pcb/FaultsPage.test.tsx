import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initI18n } from "@/i18n/i18n";
import { FaultsPage } from "./FaultsPage";
import { faultsFound } from "./ticks-store";

const page = (path = "/pcb/faults") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}>
        <FaultsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );

describe("find the fault, on the page", () => {
  beforeAll(async () => {
    await initI18n();
  });
  beforeEach(() => faultsFound.set({}));

  it("hides the marks and the corrected board until the answer", async () => {
    const user = userEvent.setup();
    page("/pcb/faults?case=m02");
    const card = await screen.findByRole("region", { name: "2. Decoupling loop" });
    expect(within(card).getAllByRole("img")).toHaveLength(1);
    expect(within(card).queryByText(/Pin 8: here/)).toBeNull();
    await user.click(within(card).getByRole("button", { name: /larger value/ }));
    expect(within(card).getByRole("status").textContent).toMatch(/^That is not it\./);
    await user.click(within(card).getByRole("button", { name: /far from pin 8/ }));
    expect(document.activeElement?.textContent).toMatch(/^That is it\. C1 is far/);
    expect(within(card).getAllByRole("img")).toHaveLength(2);
    expect(within(card).getByText(/Pin 8: here/)).toBeTruthy();
    expect(within(card).getByText(/ERC 0, DRC 0\. It does not find this fault/)).toBeTruthy();
    expect(screen.getByText("1 of 23 found")).toBeTruthy();
  });

  it("shows the answer without counting it, and says when DRC does find it", async () => {
    const user = userEvent.setup();
    page("/pcb/faults?case=m06");
    await user.click(await screen.findByRole("button", { name: "Show the answer" }));
    expect(screen.getByText(/DRC does find it: 1 notice/)).toBeTruthy();
    expect(screen.getByText("0 of 23 found")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /in KiCad/ })).toHaveLength(2);
  });

  it("goes from the modes to the cases", async () => {
    const user = userEvent.setup();
    page("/pcb/faults?case=m15");
    await user.click(await screen.findByRole("button", { name: "Next" }));
    const card = await screen.findByRole("region", { name: /1\. The MCU resets/ });
    expect(document.activeElement).toBe(card);
  });
});
