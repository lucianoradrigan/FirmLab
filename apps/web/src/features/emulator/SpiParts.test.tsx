import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initI18n } from "@/i18n/i18n";
import { cardFiles, SpiParts, type useSpiParts } from "./SpiParts";

beforeAll(async () => {
  await initI18n();
});

const parts = (): ReturnType<typeof useSpiParts> => ({
  attach: vi.fn(),
  input: vi.fn(),
  display: null,
  tft: null,
  files: null,
  heard: new Set(["mcp3008"]),
  log: [],
  setCanvas: vi.fn(),
});

describe("SPI parts panel", () => {
  it("names the pins of the board it runs on (Etapa 27B.3)", async () => {
    const { unmount } = render(<SpiParts parts={parts()} running board="nucleo-g474re" />);
    expect(await screen.findByText(/^MCP3008 \(SPI1, CS D7 \(PA8\)\)/)).toBeTruthy();
    unmount();
    render(<SpiParts parts={parts()} running board="esp32-s3-devkitc1" />);
    expect(await screen.findByText(/^MCP3008 \(SPI2, CS GPIO21\)/)).toBeTruthy();
  });
  it("shows the microSD's files, each to read and to download as it is (C3.5)", async () => {
    const text = "seq,temperatura_c\n0,21.0\n";
    const files = cardFiles(JSON.stringify([{ name: "lecturas.csv", size: text.length, text }, { name: "grande.bin", size: 99_999, text: "ab" }]));
    const { unmount } = render(<SpiParts parts={{ ...parts(), files }} running />);
    const link = await screen.findByRole("link", { name: /lecturas\.csv/, hidden: true });
    expect(link.getAttribute("download")).toBe("lecturas.csv");
    expect(atob(link.getAttribute("href")!.split(",")[1]!)).toBe(text);
    expect(screen.queryByRole("link", { name: /grande\.bin/, hidden: true })).toBeNull(); // cut: not offered as if it were whole
    unmount();
    render(<SpiParts parts={{ ...parts(), heard: new Set(), files: [] }} running />);
    expect(await screen.findByText(/no files yet|no tiene archivos/)).toBeTruthy();
    for (const bad of ["", "{}", '[{"name":1}]', undefined]) expect(cardFiles(bad)).toBeNull();
  });
});
