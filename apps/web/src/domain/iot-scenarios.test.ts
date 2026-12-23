import { environment, linkBudget, loraProfile, PROFILES } from "@firmlab/sim-core/rf";
import { describe, expect, it } from "vitest";
import { checkIot, type IotState } from "./iot";
import { linkBudgets, worstQuality } from "./iot-radio";
import { LORA_SCENARIO, scenarioNetwork } from "./iot-scenarios";
import { IotNetwork } from "./iot-sim";

const run = (s: IotState, ms = 20_000) => {
  const n = new IotNetwork(s);
  n.tick(ms);
  const frames = n.view().frames;
  return { stats: [...n.stats.values()], byLink: n.stats, rate: (o: string) => frames.filter((f) => f.outcome === o).length / frames.length };
};
const sum = (r: ReturnType<typeof run>, k: "sent" | "delivered" | "lost" | "radioRetries") => r.stats.reduce((a, s) => a + s[k], 0);

describe("the five radio scenarios (T4.9)", () => {
  it("each one is a clean network", () => {
    for (const make of Object.values(scenarioNetwork)) expect(checkIot(make()).filter((w) => w.kind !== "espnowSize")).toEqual([]);
  });

  it("short line of sight: everything arrives, the first time", () => {
    const s = scenarioNetwork.line();
    expect(worstQuality(linkBudgets(s, s.links[0]!))).toBe("good");
    expect(run(s).byLink.get("l1")).toMatchObject({ sent: 40, lost: 0, radioRetries: 0 });
  });

  it("indoors with walls: the near node loses nothing, the far one does, by signal", () => {
    const r = run(scenarioNetwork.walls(), 120_000);
    expect(r.byLink.get("l-a")).toMatchObject({ lost: 0 });
    const away = r.byLink.get("l-b")!;
    expect(away.radioRetries).toBeGreaterThan(50);
    expect(away.lost).toBeGreaterThan(3);
    expect(away.delivered).toBeGreaterThan(away.lost);
  });

  it("hidden node: they collide a lot, and hardly when moved to the same side", () => {
    const s = scenarioNetwork.hidden();
    const together = { ...s, nodes: s.nodes.map((n) => (n.id === "a" ? { ...n, x: 480 } : n)) };
    expect(run(s).rate("collision")).toBeGreaterThan(0.25);
    expect(run(together).rate("collision")).toBeLessThan(0.1);
  });

  it("busy channel: a good signal and lost messages, because the radio queues are full", () => {
    const s = scenarioNetwork.busy();
    expect(s.links.every((l) => worstQuality(linkBudgets(s, l)) === "good")).toBe(true);
    const r = run(s, 10_000);
    expect(r.rate("signal")).toBeLessThan(0.01);
    expect(sum(r, "lost")).toBeGreaterThan(sum(r, "sent") * 0.1);
    const few = { ...s, links: s.links.slice(0, 4) };
    expect(sum(run(few, 10_000), "lost")).toBe(0);
  });

  it("LoRa, long range: SF12 arrives at 16 km after 1.48 s; SF7 and Wi-Fi do not", () => {
    const { mode, env, distanceM, bytes } = LORA_SCENARIO;
    const at = (p: Parameters<typeof linkBudget>[0] | null) => (p ? linkBudget(p, environment(env), { distanceM, bytes }) : null);
    const sf12 = at(loraProfile(mode));
    expect(sf12?.per).toBeLessThan(0.01);
    expect(sf12?.airtimeUs).toBeCloseTo(1_482_752, 0);
    const sf7 = at(loraProfile({ ...mode, sf: 7 }));
    expect(sf7?.per).toBeGreaterThan(0.6);
    expect((sf12?.airtimeUs ?? 0) / (sf7?.airtimeUs ?? 1)).toBeGreaterThan(20);
    expect(at(PROFILES["wifi-b-1m"])?.per).toBeGreaterThan(0.99);
  });
});
