import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initI18n } from "@/i18n/i18n";
import { SpiParts, type useSpiParts } from "./SpiParts";

beforeAll(async () => {
  await initI18n();
});

const parts = (): ReturnType<typeof useSpiParts> => ({
  attach: vi.fn(),
  input: vi.fn(),
  display: null,
  tft: null,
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
});
