import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { BLOCKS, SAFETY, SOURCES } from "@/domain/power/blocks";
import { adcLab, balanceLab, CASES, chargeLab, fastLab, type Finding, linearLab, nodeLab, qiLab, shareLab } from "@/domain/power/labs";
import { i18n } from "@/i18n/i18n";
import en from "@/locales/en/circuits.json";
import es from "@/locales/es/circuits.json";
import { loadPowerProgram } from "@/platform/power-programs";
import { PowerBlockPage, PowerHome } from "./PowerPages";

afterEach(cleanup);
const at = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((x, k) => (typeof x === "object" && x !== null ? (x as Record<string, unknown>)[k] : undefined), o);

/** Every verdict the labs can give, by block, walking their choices. */
function everyFinding(): Map<string, readonly string[]> {
  const out = new Map<string, readonly string[]>();
  const add = (block: string, l: readonly Finding[]) => l.forEach((f) => out.set(`${block}.findings.${f.id}`, Object.keys(f.values ?? {})));
  for (const cells of [1, 2, 3] as const) for (const topK of [100, 390]) for (const nf of [10, 1000]) for (const switched of [true, false]) add("adc", adcLab({ cells, topK, nf, switched }).findings);
  for (const c of CASES) for (const p of ["window", "jeita"] as const) add("charge", chargeLab(c, p).findings);
  for (const ohms of [2000, 10_000]) add("linear", linearLab({ ohms, inputV: 4.5, theta: 230, ambientC: 25 }).findings);
  add("linear", linearLab({ ohms: 2000, inputV: 6, theta: 230, ambientC: 25 }).findings);
  for (const tempC of [-5, 5, 25, 50]) for (const firmware of [true, false]) for (const input of ["usb", "pd9"] as const) add("fast", fastLab({ cell: "ncr", amps: 3, input, tempC, firmware }).findings);
  for (const watch of ["pack", "cells"] as const) add("balance", balanceLab({ ahead: 0.1, watch, balancer: "none" }).findings);
  for (const load of [0.01, 0.3, 1]) for (const path of [true, false]) add("protect", shareLab(load, path).findings);
  for (const kind of ["overcharge", "overdischarge", "overcurrent", "short"]) out.set(`protect.findings.${kind}`, ["ms"]).set(`protect.findings.${kind}-open`, ["a"]);
  for (const mm of [0, 10, 16]) for (const metal of [true, false]) add("qi", qiLab(5, mm, metal).findings);
  for (const peakMa of [100, 500, 1000]) for (const avgMa of [1, 20]) for (const endV of [3, 3.4]) add("node", nodeLab({ avgMa, peakMa, endV }).findings);
  return out;
}

describe.each([
  ["en", en],
  ["es", es],
])("the power section's texts (%s)", (_, texts) => {
  it("explains every verdict there can be, with the figures it has", () => {
    for (const [id, values] of everyFinding()) {
      const text = at(texts, `power.${id}`);
      expect(text, id).toBeTypeOf("string");
      expect([...String(text).matchAll(/\{\{(\w+)\}\}/g)].every((m) => values.includes(m[1] ?? "")), id).toBe(true);
    }
  });
  it("has the page of every block and the safety notice", () => {
    for (const b of BLOCKS) {
      for (const k of ["title", "card", "lead", "idea1", "idea2", "idea3", "model", "program"]) expect(at(texts, `power.${b.id}.${k}`), `${b.id} ${k}`).toBeTypeOf("string");
      for (const c of b.circuits) expect(at(texts, `power.sheets.${c}`), c).toBeTypeOf("string");
    }
    for (const k of SAFETY) expect(at(texts, `power.safety.${k}`), k).toBeTypeOf("string");
  });
});

describe("the power pages", () => {
  beforeAll(() => i18n.loadNamespaces(["circuits", "integration"]));
  const show = (node: React.ReactNode) =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    );

  it("list the eight blocks under the safety notice", () => {
    show(<PowerHome />);
    expect(screen.getByRole("complementary", { name: en.power.safety.title })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBe(1 + BLOCKS.length);
  });

  it.each(BLOCKS)("$id: safety, lab, schematic, program and sources, with no missing text", async (block) => {
    const missing = vi.spyOn(console, "error");
    const { container } = show(<PowerBlockPage block={block} />);
    expect(screen.getByRole("complementary", { name: en.power.safety.title })).toBeTruthy();
    expect(await screen.findByRole("application", {}, { timeout: 20_000 })).toBeTruthy();
    const written = await loadPowerProgram(block.id);
    await waitFor(() => expect(screen.getByRole("region", { name: en.power.program.code }).textContent).toBe(written));
    const sources = within(screen.getByRole("region", { name: en.minimal.sources }));
    expect(sources.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(block.sources.map((s) => SOURCES[s].url));
    // A key with no text shows as the key itself.
    expect(container.textContent).not.toMatch(/power\.\w+\.|\{\{/);
    expect(missing).not.toHaveBeenCalled();
  });

  it("changes its verdict with the choice: the switch clears the start-up trap", () => {
    show(<PowerBlockPage block={BLOCKS[0]} />);
    const verdict = () => screen.getByRole("status").textContent;
    expect(verdict()).toContain(en.power.adc.findings["boot-trap"]);
    fireEvent.click(screen.getByRole("switch", { name: en.power.adc.switch }));
    expect(verdict()).toContain(en.power.adc.findings.none);
  });
});
