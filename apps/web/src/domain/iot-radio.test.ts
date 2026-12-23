import { describe, expect, it } from "vitest";
import { ESPNOW_BROADCAST, type IotLink, type IotNode, type IotState, newLink, removeNode, VIRTUAL_BROKER } from "./iot";
import { migrateProject, type Project, stateOf } from "./integration";
import { budgetOf, linkBudgets, profileOf, qualityOf } from "./iot-radio";
import { BLE_SUPERVISION_MS, IotNetwork, type LossReason } from "./iot-sim";

const node = (id: string, role: IotNode["role"], x: number, board = "esp32-s3-devkitc1"): IotNode => ({ id, board, role, name: id, blocks: [], x, y: 0 });
const br: IotNode = { id: "br", board: VIRTUAL_BROKER, role: "broker", name: "br", blocks: [] };
const far = (l: IotLink): IotLink => ({ ...l, reach: "distance" });
/** One sensor at x metres from the access point, and the gateway two metres from it. */
function at(x: number, protocol: IotLink["protocol"], change: Partial<IotLink> = {}, env = { env: "free" } as NonNullable<IotState["radio"]>): IotState {
  const s = node("s", "sensor", x);
  const gw = node("gw", "gateway", protocol === "espnow" || protocol === "ble" ? 0 : 2);
  return { nodes: [s, gw, br], links: [{ ...far(newLink("l", s, gw, protocol, br, "02:00:00:00:00:02")), ...change }], radio: env };
}
const run = (s: IotState, ms = 60_000, seed = 1) => {
  const n = new IotNetwork(s, seed);
  n.tick(ms);
  return n;
};
/** The edge of the coverage in free space, with 1 Mbps: about 9 km. */
const EDGE = 9300;
const FAR = 10 * EDGE;

describe("links by distance (T4.5, T4.6)", () => {
  it("near, everything arrives in milliseconds, over two hops for Wi-Fi", () => {
    for (const p of ["mqtt", "udp", "tcp", "espnow"] as const) {
      const n = run(at(5, p), 20_500);
      expect(n.stats.get("l"), p).toMatchObject({ sent: 20, delivered: 20, lost: 0, retries: 0 });
      const took = (n.stats.get("l")?.tookMs ?? 0) / 20;
      expect(took, p).toBeGreaterThan(0.5);
      expect(took, p).toBeLessThan(10);
      expect(new Set(n.view().frames.map((f) => `${f.from}>${f.to}`)), p).toEqual(new Set(p === "espnow" ? ["s>gw"] : ["s>ap", "ap>gw"]));
    }
  });

  it("further away the radio tries more and the message takes longer; past the edge UDP is lost and TCP keeps trying", () => {
    const near = run(at(10, "udp"));
    const edge = run(at(1.7 * EDGE, "udp"));
    const beyond = run(at(FAR, "udp"));
    const mean = (n: IotNetwork) => (n.stats.get("l")?.tookMs ?? 0) / (n.stats.get("l")?.delivered ?? 1);
    expect(edge.stats.get("l")?.radioRetries).toBeGreaterThan(near.stats.get("l")?.radioRetries ?? 0);
    expect(mean(edge)).toBeGreaterThan(mean(near));
    expect(beyond.stats.get("l")).toMatchObject({ delivered: 0, retries: 0 });
    expect(beyond.stats.get("l")?.radioRetries).toBeGreaterThan(300);
    const tcp = run(at(FAR, "tcp"), 10_000).stats.get("l");
    expect(tcp).toMatchObject({ delivered: 0, lost: 0 });
    expect(tcp?.retries).toBeGreaterThan(5);
  });

  it("the log tells the radio's retry from the protocol's, and every loss has one reason", () => {
    const n = run(at(EDGE * 2.2, "mqtt", { qos: 1 }), 30_000);
    const log = n.view(300).log;
    expect(log.some((e) => e.kind === "radioRetry" && (e.attempt ?? 0) > 1 && e.reason === "signal")).toBe(true);
    expect(log.some((e) => e.kind === "retry" && e.attempt === undefined)).toBe(true);
    const REASONS: readonly LossReason[] = ["channel", "size", "signal", "collision", "queue", "down"];
    const channel = at(5, "espnow");
    const cases = [
      at(FAR, "udp"),
      { ...channel, nodes: channel.nodes.map((x) => (x.id === "gw" ? { ...x, channel: 6 } : x)) },
      at(FAR, "espnow"),
      at(FAR, "espnow", { peer: ESPNOW_BROADCAST }),
    ];
    for (const s of cases) {
      const net = run(s, 5500);
      const lost = net.view(300).log.filter((e) => e.kind === "lost");
      expect(lost).toHaveLength(5);
      for (const e of lost) expect(REASONS).toContain(e.reason);
      expect(net.stats.get("l")).toMatchObject({ sent: 5, delivered: 0, lost: 5 });
    }
  });

  it("ESP-NOW: the callback follows the radio; a broadcast is sent once and always says SUCCESS", () => {
    const ok = (s: IotState) => run(s, 3500).view(300).log.filter((e) => e.kind === "sendCb").map((e) => e.ok);
    expect(ok(at(5, "espnow"))).toEqual([true, true, true]);
    expect(ok(at(FAR, "espnow"))).toEqual([false, false, false]);
    const cast = run(at(FAR, "espnow", { peer: ESPNOW_BROADCAST }), 3500);
    expect(cast.view(300).log.filter((e) => e.kind === "sendCb").every((e) => e.ok)).toBe(true);
    expect(cast.view().frames).toHaveLength(3);
  });

  it("a configuration goes over the air too: it arrives near, and is lost or insisted on far", () => {
    for (const p of ["mqtt", "udp", "espnow", "ble"] as const) {
      const n = new IotNetwork(at(5, p));
      n.sendConfig("s", 2, 500);
      n.tick(500);
      expect(n.acks.get("s"), p).toBe(2);
    }
    const ble = new IotNetwork(at(5000, "ble"));
    ble.sendConfig("s", 2, 500);
    ble.tick(BLE_SUPERVISION_MS + 500);
    expect(ble.acks.has("s")).toBe(false);
    expect(ble.log.filter((e) => e.kind === "lost").map((e) => e.reason)).toEqual(["signal"]);
    expect(ble.stats.get("l")?.radioRetries).toBeGreaterThan(10);
  });

  it("moving a node changes the link at once, and the seed repeats the run", () => {
    const n = run(at(FAR, "udp"), 5500);
    expect(n.stats.get("l")?.delivered).toBe(0);
    n.move(at(10, "udp"));
    n.tick(5000);
    expect(n.stats.get("l")?.delivered).toBe(5);
    const s = at(EDGE, "mqtt", {}, { env: "outdoor", n: 2 });
    expect(run(s, 30_000, 4).view(300)).toEqual(run(s, 30_000, 4).view(300));
  });

  it("the numbers shown are the ones the air uses, the same both ways", () => {
    const s = at(40, "mqtt", {}, { env: "walls", seed: 9 });
    const [up, down] = linkBudgets(s, s.links[0]!);
    const n = run(s, 1500);
    expect(n.view().frames[0]?.rssiDbm).toBeCloseTo(up?.budget.rssiDbm ?? 0, 9);
    const p = profileOf(s, s.links[0]!);
    expect(budgetOf(s, "s", "ap", p, 50)).toEqual(budgetOf(s, "ap", "s", p, 50));
    expect(down?.budget.distanceM).toBe(2);
    expect([20, 10, 0, -10].map(qualityOf)).toEqual(["good", "fair", "poor", "none"]);
  });

  it("a snapshot and removing a node keep the radio; a project without one stays by hand", () => {
    const s = at(40, "udp");
    const p = { schema: 4, id: "p", name: "p", updated: "", created: "", snapshots: [], increments: [], boards: [], links: [], iot: s } as unknown as Project;
    expect(stateOf(p).iot?.radio).toEqual(s.radio);
    expect(removeNode(s, "gw").radio).toEqual(s.radio);
    expect(migrateProject(p).iot).toEqual(s);
    const plain = at(9e9, "udp", { reach: undefined });
    expect(run(plain, 5500).stats.get("l")?.delivered).toBe(5);
    expect(run(plain, 5500).view().frames).toEqual([]);
  });
});
