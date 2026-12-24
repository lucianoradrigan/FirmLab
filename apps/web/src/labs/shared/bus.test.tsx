import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LINE_LESSONS } from "@/content/lessons/line-labs";
import { screenContext } from "@/features/assistant/screen-context";
import { i18n, initI18n } from "@/i18n/i18n";
import type { WidgetProps } from "@/widgets/types";
import { BusPreview } from "./BusPreview";

const show = (id: string) => render(<BusPreview lesson={LINE_LESSONS.find((l) => l.id === id) as WidgetProps["lesson"]} />);

describe("the bus labs (Línea T, T3.9)", () => {
  beforeAll(async () => {
    await initI18n();
    await i18n.loadNamespaces("labs-shared");
    await i18n.changeLanguage("en");
  });
  beforeEach(() => screenContext.reset());

  it("BUS-01 says it is not emulated, starts with the mistake, and is answered once it is fixed", () => {
    show("BUS-01");
    expect(screen.getByText("Teaching simulator · not emulated")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("let go too soon");
    fireEvent.click(screen.getByRole("button", { name: "Last stop bit out" }));
    expect(screen.getByRole("status").textContent).toBe("Question and answer arrive whole.");
    expect(screen.getByText("Answer: 7 of 7 characters right")).toBeTruthy();
    expect(screenContext.get().facts).toContain("rs485 baud=9600 release=sent");
  });

  it("BUS-02 orders the messages by identifier, and takes a broken node off", () => {
    show("BUS-02");
    expect(screen.getByText("Teaching simulator · not emulated")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Brake, Sensor, Panel");
    fireEvent.change(screen.getByLabelText("Identifier: Panel"), { target: { value: String(0x050) } });
    expect(screen.getByRole("status").textContent).toContain("Panel, Brake, Sensor");
    fireEvent.click(screen.getByRole("button", { name: "The brake is broken" }));
    expect(screen.getAllByText(/256 \/ 0 · off the bus/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "See try 3" }));
    expect(screen.getByRole("region", { name: "Try 3, bit by bit" })).toBeTruthy();
  });
});
