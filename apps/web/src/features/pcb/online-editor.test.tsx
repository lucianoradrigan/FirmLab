import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { Suspense } from "react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { queryClient } from "@/app/query-client";
import { i18n, initI18n } from "@/i18n/i18n";
import { PcbHome } from "./PcbHome";

describe("the online editor", () => {
  beforeAll(async () => {
    await initI18n();
  });

  it.each([
    ["es", "Un editor en el navegador (opcional)", ["externo", "necesita internet", "no oficial de KiCad"]],
    ["en", "An editor in the browser (optional)", ["external", "needs internet", "not official KiCad"]],
  ])("is only a link, and says what it is (%s)", async (language, title, marks) => {
    await i18n.changeLanguage(language);
    const { container, unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Suspense fallback={null}>
            <PcbHome />
          </Suspense>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const box = within(await screen.findByRole("complementary", { name: title }));
    expect(box.getAllByRole("listitem").map((li) => li.textContent)).toEqual(marks);
    const link = box.getByRole("link", { name: /ZiroEDA/ });
    expect(link.getAttribute("href")).toBe("https://designer.ziroeda.com/");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(container.querySelector("iframe")).toBeNull();
    unmount();
  });
});
