import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { BackBar } from "./BackBar";

// Etapa 25.1: a detail page's way back to its list.
describe("BackBar", () => {
  const page = () => {
    const router = createMemoryRouter(
      [{ path: "/boards/:id", element: <BackBar to="/boards" back="All boards" section="Boards" current="Arduino Uno R3" /> }],
      { initialEntries: ["/boards/arduino-uno-r3"] },
    );
    render(<RouterProvider router={router} />);
  };

  it("links back to the list, by its button and by the breadcrumb", () => {
    page();
    const back = screen.getByRole("link", { name: "All boards" });
    expect(back.getAttribute("href")).toBe("/boards");
    expect(screen.getByRole("link", { name: "Boards" }).getAttribute("href")).toBe("/boards");
  });

  it("names the page it is on, as the breadcrumb's current item, inside a labelled navigation", () => {
    page();
    const nav = screen.getByRole("navigation");
    expect(nav.getAttribute("aria-label")).toBeTruthy();
    expect(screen.getByText("Arduino Uno R3").getAttribute("aria-current")).toBe("page");
  });
});
