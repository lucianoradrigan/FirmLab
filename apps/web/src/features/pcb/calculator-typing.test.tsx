import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";
import { CalculatorPage } from "./CalculatorsPage";
import { CALCULATORS } from "./calculators";

// C2.1: the inputs live in the URL, and the URL lands late on a busy computer (here, a loader that
// waits). What is typed meanwhile stays in the box and reaches the URL whole.
it("keeps what is typed while the URL is still on its way, and follows the back button", async () => {
  const calc = CALCULATORS.find((c) => c.id === "trace")!;
  const waiting: (() => void)[] = [];
  let slow = false;
  const router = createMemoryRouter(
    [{ path: "/pcb/calculators/trace", loader: () => (slow ? new Promise<null>((done) => waiting.push(() => done(null))) : null), element: <CalculatorPage calc={calc} /> }],
    { initialEntries: ["/pcb/calculators/trace"] },
  );
  render(<RouterProvider router={router} />);
  const current = await screen.findByRole<HTMLInputElement>("textbox", { name: /Current/ });
  const before = current.value;
  slow = true;
  await userEvent.clear(current);
  await userEvent.type(current, "5.2");
  expect(current.value).toBe("5.2");
  await act(async () => waiting.forEach((done) => done()));
  expect(new URLSearchParams(router.state.location.search).get("current")).toBe("5.2");
  expect(current.value).toBe("5.2");

  slow = false;
  await act(() => router.navigate("/pcb/calculators/trace?current=7"));
  expect(current.value).toBe("7");
  await act(() => router.navigate("/pcb/calculators/trace"));
  expect(current.value).toBe(before);
  await act(() => router.navigate(-1));
  expect(current.value).toBe("7");
});
