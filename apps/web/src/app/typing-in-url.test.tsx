import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";
import { AtlasPage } from "@/features/chip/pages/AtlasPage";
import { CalculatorPage } from "@/features/pcb/CalculatorsPage";
import { CALCULATORS } from "@/features/pcb/calculators";
import { TutorialLibrary } from "@/features/pcb/TutorialLibrary";
import { ResourcesPage } from "@/features/study/ResourcesPage";

// C2.1 and C2.9: these boxes live in the URL, and the URL lands late on a busy computer (here, a loader
// that waits). What is typed meanwhile stays in the box and reaches the URL whole.
const trace = CALCULATORS.find((c) => c.id === "trace")!;
const BOXES: [string, ReactElement, () => Promise<HTMLElement>, string][] = [
  ["a calculator", <CalculatorPage key="c" calc={trace} />, () => screen.findByRole("textbox", { name: /Current/ }), "current"],
  ["the resources", <ResourcesPage key="r" />, () => screen.findByRole("searchbox"), "q"],
  ["the tutorial library", <TutorialLibrary key="t" />, () => screen.findByRole("searchbox"), "q"],
  ["the block atlas", <AtlasPage key="a" />, () => screen.findByRole("searchbox"), "q"],
];

it.each(BOXES)("%s keeps what is typed while the URL is still on its way", async (_name, page, box, param) => {
  const waiting: (() => void)[] = [];
  let slow = false;
  const router = createMemoryRouter([{ path: "/p", loader: () => (slow ? new Promise<null>((done) => waiting.push(() => done(null))) : null), element: page }], {
    initialEntries: [`/p?${param}=2.5`],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const input = (await box()) as HTMLInputElement;
  expect(input.value).toBe("2.5");
  slow = true;
  await userEvent.clear(input);
  await userEvent.type(input, "wifi ap");
  expect(input.value).toBe("wifi ap");
  await act(async () => waiting.forEach((done) => done()));
  expect(new URLSearchParams(router.state.location.search).get(param)).toBe("wifi ap");
  expect(input.value).toBe("wifi ap");

  // Another address, and back: the box follows.
  slow = false;
  await act(() => router.navigate(`/p?${param}=led`));
  expect(input.value).toBe("led");
  await act(() => router.navigate(-1));
  expect(input.value).toBe("wifi ap");
});

it("a search just emptied does not come back when a type is chosen (C2.10)", async () => {
  let slow = false;
  const router = createMemoryRouter([{ path: "/p", loader: () => (slow ? new Promise<null>(() => {}) : null), element: <ResourcesPage /> }], { initialEntries: ["/p?q=led"] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const input = (await screen.findByRole("searchbox")) as HTMLInputElement;
  slow = true;
  await userEvent.clear(input);
  slow = false;
  await userEvent.selectOptions(screen.getAllByRole("combobox")[0]!, "lesson");
  expect(router.state.location.search).toBe("?kind=lesson");
});
