import { describe, expect, it } from "vitest";
import { type IotLink, type IotNode, type IotState, newLink, VIRTUAL_BROKER } from "./iot";
import { BLE_CONN_INTERVAL_MS, IotNetwork, RETRY_MS } from "./iot-sim";

const node = (id: string, role: IotNode["role"], board = "esp32-s3-devkitc1"): IotNode => ({ id, board, role, name: id, blocks: [] });
const s1 = node("nodo-1", "sensor");
const s2 = node("nodo-2", "sensor");
const gw = node("gateway", "gateway", "raspberry-pi-5");
const br = node("broker", "broker", VIRTUAL_BROKER);
const net = (links: IotLink[]): IotState => ({ nodes: [s1, s2, gw, br], links });
const mqtt = (qos: 0 | 1, from = s1, id = "l1") => ({ ...newLink(id, from, gw, "mqtt", br), qos });

describe("the simulated network", () => {
  it("delivers every message on a good link, through the broker, with the protobuf telemetry", () => {
    const n = new IotNetwork(net([mqtt(1), mqtt(1, s2, "l2")]));
    n.tick(10_500);
    expect(n.stats.get("l1")).toMatchObject({ sent: 10, delivered: 10, lost: 0 });
    expect(n.series.get("nodo-1")?.map((x) => x.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(n.series.get("nodo-2")).toHaveLength(10);
    expect(n.log.find((e) => e.kind === "publish")?.bytes).toBeGreaterThan(20);
  });

  it("QoS 0 loses what the link loses; QoS 1 retries until it arrives", () => {
    const zero = new IotNetwork(net([mqtt(0)]), 7);
    const one = new IotNetwork(net([mqtt(1)]), 7);
    for (const n of [zero, one]) n.setCondition("l1", { loss: 0.3 });
    zero.tick(100_000);
    one.tick(100_000 + 10 * RETRY_MS);
    expect(zero.stats.get("l1")?.lost).toBeGreaterThan(10);
    expect(one.stats.get("l1")).toMatchObject({ lost: 0 });
    expect(one.stats.get("l1")?.retries).toBeGreaterThan(10);
    // Every message arrives, but for the last ones still on their way when the clock stops.
    const { sent = 0, delivered = 0 } = one.stats.get("l1") ?? {};
    expect(sent - delivered).toBeLessThanOrEqual(3);
  });

  it("while a link is down QoS 1 is queued and arrives when it comes back; UDP is simply lost", () => {
    const n = new IotNetwork(net([mqtt(1), { ...newLink("u", s2, gw, "udp") }]));
    n.setCondition("l1", { down: true });
    n.setCondition("u", { down: true });
    n.tick(5000);
    expect(n.series.get("nodo-1")).toBeUndefined();
    n.setCondition("l1", { down: false });
    n.setCondition("u", { down: false });
    n.tick(100);
    expect(n.series.get("nodo-1")?.map((x) => x.seq)).toEqual([0, 1, 2, 3, 4]);
    expect(n.stats.get("u")).toMatchObject({ sent: 5, lost: 5 });
    expect(n.log.some((e) => e.kind === "down") && n.log.some((e) => e.kind === "up")).toBe(true);
  });

  it("TCP retransmits a lost segment but cannot help while the connection is down", () => {
    const n = new IotNetwork(net([{ ...newLink("t", s1, gw, "tcp") }]), 3);
    n.setCondition("t", { loss: 0.5 });
    n.tick(20_000 + 10 * RETRY_MS);
    expect(n.stats.get("t")?.lost).toBe(0);
    n.setCondition("t", { loss: 0, down: true });
    n.tick(3000);
    expect(n.stats.get("t")?.lost).toBeGreaterThan(0);
  });

  it("a late subscriber gets the retained message", () => {
    const pub = { ...mqtt(1), retain: true };
    const late = { ...newLink("sub", s2, gw, "mqtt", br), topic: "firmlab/nodo-2/telemetria", filter: "firmlab/nodo-1/telemetria", intervalMs: 1_000_000 };
    const n = new IotNetwork(net([pub, late]));
    n.setCondition("sub", { down: true });
    n.setCondition("l1", { down: false });
    n.tick(1500);
    n.setCondition("sub", { down: false });
    expect(n.log.some((e) => e.kind === "retained" && e.link === "sub")).toBe(true);
  });

  it("a configuration change is applied and acknowledged with its version", () => {
    const n = new IotNetwork(net([mqtt(1)]));
    n.tick(1000);
    expect(n.sendConfig("nodo-1", 2, 250)).toBe(true);
    n.tick(1000);
    expect(n.acks.get("nodo-1")).toBe(2);
    expect(n.configVersion.get("nodo-1")).toBe(2);
    expect(n.stats.get("l1")?.sent).toBeGreaterThanOrEqual(4);
  });

  it("is deterministic for a seed", () => {
    const run = () => {
      const n = new IotNetwork(net([mqtt(0)]), 42);
      n.setCondition("l1", { loss: 0.2 });
      n.tick(30_000);
      return n.stats.get("l1");
    };
    expect(run()).toEqual(run());
  });

  // Etapa 17.4: a virtual node can publish from a sensor model instead of the made-up wave.
  it("a node with a sensor model publishes the model's values, and goes back to the wave without it", () => {
    const n = new IotNetwork(net([mqtt(1)]));
    n.setSource("nodo-1", (t) => ({ temperature_c: 30 + t / 1000, humidity_pct: 61.23 }));
    expect(n.hasSource("nodo-1")).toBe(true);
    n.tick(2_500);
    expect(n.series.get("nodo-1")?.map((x) => x.celsius)).toEqual([31, 32]);
    n.setSource("nodo-1", null);
    n.tick(1_000);
    expect(n.series.get("nodo-1")?.at(-1)?.celsius).toBeLessThan(26);
  });

  // Línea T, T0.2 (D1): TCP is a stream. A segment that arrives early waits for the missing one.
  it("TCP delivers in order at any loss: a lost segment holds back the ones behind it", () => {
    let held = 0;
    for (const loss of [0.1, 0.2, 0.3, 0.4, 0.5])
      for (let seed = 1; seed <= 50; seed++) {
        const n = new IotNetwork(net([{ ...newLink("t", s1, gw, "tcp"), intervalMs: 250 }]), seed);
        n.setCondition("t", { loss });
        n.tick(20_000);
        const seqs = n.series.get("nodo-1")?.map((x) => x.seq) ?? [];
        // Every one, from the first: nothing out of order and nothing skipped.
        expect(seqs, `loss ${loss}, seed ${seed}`).toEqual(seqs.map((_, i) => i));
        expect(seqs.length).toBeGreaterThan(0);
        held += n.log.filter((e) => e.kind === "waiting").length;
        for (const e of n.log) if (e.kind === "waiting") expect(e.behind).toBeLessThan(e.seq ?? -1);
      }
    expect(held).toBeGreaterThan(0);
  });

  it("TCP stays in order when the latency drops or the connection breaks midway", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const n = new IotNetwork(net([{ ...newLink("t", s1, gw, "tcp"), intervalMs: 250 }]), seed);
      n.setCondition("t", { loss: 0.3, latencyMs: 2000 });
      n.tick(5000);
      n.setCondition("t", { latencyMs: 20 });
      n.tick(5000);
      n.setCondition("t", { down: true });
      n.tick(3000);
      n.setCondition("t", { down: false, loss: 0 });
      n.tick(10_100);
      const seqs = n.series.get("nodo-1")?.map((x) => x.seq) ?? [];
      expect(seqs, `seed ${seed}`).toEqual([...new Set(seqs)].sort((a, b) => a - b));
      // It recovers, and each segment ends in one place: delivered or lost.
      const { sent = 0, delivered = 0, lost = 0 } = n.stats.get("t") ?? {};
      expect(lost).toBeGreaterThan(0);
      expect(delivered + lost, `seed ${seed}`).toBe(sent);
      expect(seqs.at(-1)).toBe(sent - 1);
    }
  });

  // Línea T, T0.3 (D2): the BLE link layer sends a lost packet again, so loss is delay.
  it("BLE: loss delays the configuration, only a link that is down loses it", () => {
    const run = (loss: number) => {
      const latencies: number[] = [];
      let retries = 0;
      let lost = 0;
      for (let seed = 1; seed <= 50; seed++) {
        const n = new IotNetwork(net([newLink("b", s1, gw, "ble")]), seed);
        n.setCondition("b", { loss });
        n.sendConfig("nodo-1", 2, 500);
        n.tick(60_000);
        expect(n.acks.get("nodo-1"), `loss ${loss}, seed ${seed}`).toBe(2);
        latencies.push(n.log.find((e) => e.kind === "ack")?.t ?? Infinity);
        retries += n.stats.get("b")?.retries ?? 0;
        lost += n.log.filter((e) => e.kind === "lost").length;
      }
      return { mean: latencies.reduce((a, b) => a + b, 0) / latencies.length, retries, lost };
    };
    const good = run(0);
    const bad = run(0.5);
    // Without loss, as always: 20 ms there and 20 ms back.
    expect(good).toEqual({ mean: 40, retries: 0, lost: 0 });
    // At 50 % each of the two packets needs one more connection event on average.
    expect(bad.mean).toBeGreaterThan(good.mean + BLE_CONN_INTERVAL_MS);
    expect(bad.retries).toBeGreaterThan(50);
    expect(bad.lost).toBe(0);

    const down = new IotNetwork(net([newLink("b", s1, gw, "ble")]));
    down.setCondition("b", { down: true });
    down.sendConfig("nodo-1", 2, 500);
    down.tick(60_000);
    expect(down.acks.has("nodo-1")).toBe(false);
    expect(down.log.some((e) => e.kind === "lost" && e.version === 2)).toBe(true);
  });

  it("BLE: two configurations in a row arrive in order, whatever the loss and the latency", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const n = new IotNetwork(net([newLink("b", s1, gw, "ble")]), seed);
      n.setCondition("b", { loss: 0.5, latencyMs: 500 });
      n.sendConfig("nodo-1", 2, 500);
      n.tick(10);
      n.setCondition("b", { latencyMs: 20 });
      n.sendConfig("nodo-1", 3, 700);
      n.tick(60_000);
      expect(n.log.filter((e) => e.kind === "ack").map((e) => e.version), `seed ${seed}`).toEqual([2, 3]);
      expect(n.configVersion.get("nodo-1")).toBe(3);
    }
  });

  it("over MQTT a configuration takes the link's latency, as before", () => {
    const n = new IotNetwork(net([mqtt(1)]));
    n.setCondition("l1", { loss: 0.5 });
    n.sendConfig("nodo-1", 2, 500);
    n.tick(100);
    expect(n.log.find((e) => e.kind === "ack")?.t).toBe(40);
  });
});
