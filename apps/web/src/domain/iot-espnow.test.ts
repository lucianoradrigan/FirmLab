import { describe, expect, it } from "vitest";
import { checkIot, ESPNOW_BROADCAST, ESPNOW_MAX_BYTES, fakeMac, type IotNode, type IotState, newLink } from "./iot";
import { withEspNowPair } from "./iot-presets";
import { IotNetwork } from "./iot-sim";
import { encode, jsonSize } from "./telemetry-codec";

// Etapa 23.5: ESP-NOW in the browser's network: only between ESP32s, on one channel, 250 bytes.

const pair = (): IotState => {
  const iot = withEspNowPair({ boards: [], links: [], increments: [] }).iot;
  if (!iot) throw new Error("no network");
  return iot;
};
const kinds = (s: IotState) => checkIot(s).map((w) => w.kind);
const withNode = (s: IotState, n: Partial<IotNode> & { id: string }): IotState => ({ ...s, nodes: s.nodes.map((x) => (x.id === n.id ? { ...x, ...n } : x)) });

describe("ESP-NOW links", () => {
  it("the ready-made pair is clean: two ESP32s on channel 1, made-up MACs, no broker", () => {
    const s = pair();
    expect(checkIot(s)).toEqual([]);
    expect(s.links[0]).toMatchObject({ protocol: "espnow", peer: "02:00:00:00:00:02" });
    expect(s.nodes.map((n) => fakeMac(s, n.id))).toEqual(["02:00:00:00:00:01", "02:00:00:00:00:02"]);
  });

  it("flags a board without an ESP32 radio, another channel, a bad MAC and JSON's narrow margin", () => {
    expect(kinds(withNode(pair(), { id: "p", board: "raspberry-pi-5" }))).toContain("notEsp32");
    expect(checkIot(withNode(pair(), { id: "p", channel: 6 }))).toContainEqual({ kind: "channelMismatch", link: "l1", from: 1, to: 6 });
    const s = pair();
    expect(kinds({ ...s, links: [{ ...s.links[0]!, peer: "02:00:00:00:00" }] })).toContain("badMac");
    expect(kinds({ ...s, links: [{ ...s.links[0]!, format: "json" }] })).toContain("espnowSize");
  });

  it("a telemetry message fits in a frame: about 30 bytes in protobuf, about 170 in JSON", () => {
    const values = { node: "sensor", seq: 1234, temperature_c: 22.51, humidity_pct: 45.2, pressure_hpa: 1013.25, acc_z_g: 1, config_version: 3, time_sent_us: 123456789n };
    expect(encode("telemetry", values).length).toBeLessThan(60);
    const json = jsonSize(values);
    expect(json).toBeGreaterThan(120);
    expect(json).toBeLessThan(ESPNOW_MAX_BYTES);
  });
});

describe("ESP-NOW in the simulation", () => {
  const log = (net: IotNetwork) => net.view(600).log;

  it("unicast arrives and the send callback reports the other radio's acknowledgement", () => {
    const net = new IotNetwork(pair());
    net.tick(3500);
    const entries = log(net);
    expect(entries.filter((e) => e.kind === "deliver")).toHaveLength(3);
    expect(entries.filter((e) => e.kind === "sendCb").every((e) => e.ok)).toBe(true);
    expect(net.view().stats.get("l1")).toMatchObject({ sent: 3, delivered: 3, lost: 0 });
  });

  it("on another channel nothing arrives and the callback says FAIL", () => {
    const net = new IotNetwork(withNode(pair(), { id: "p", channel: 6 }));
    net.tick(2500);
    const entries = log(net);
    expect(entries.some((e) => e.kind === "deliver")).toBe(false);
    expect(entries.filter((e) => e.kind === "lost").every((e) => e.reason === "channel")).toBe(true);
    expect(entries.filter((e) => e.kind === "sendCb").map((e) => e.ok)).toEqual([false, false]);
  });

  it("a broadcast is never acknowledged: SUCCESS even when the frame is lost, and every ESP32 on the channel hears it", () => {
    const s = pair();
    const third: IotNode = { id: "t", board: "esp32-s3-devkitc1", role: "gateway", name: "otra", blocks: [], channel: 1 };
    const far: IotNode = { id: "f", board: "esp32-s3-devkitc1", role: "gateway", name: "lejos", blocks: [], channel: 11 };
    const state: IotState = { nodes: [...s.nodes, third, far], links: [{ ...s.links[0]!, peer: ESPNOW_BROADCAST }] };
    const net = new IotNetwork(state);
    net.tick(1500);
    const delivered = log(net).filter((e) => e.kind === "deliver").map((e) => e.to);
    expect(delivered.sort()).toEqual(["otra", "pantalla"]);
    expect(net.view().stats.get("l1")?.delivered).toBe(1);
    net.setCondition("l1", { loss: 1 });
    net.tick(1000);
    const after = log(net).filter((e) => e.t > 1500);
    expect(after.some((e) => e.kind === "deliver")).toBe(false);
    expect(after.find((e) => e.kind === "sendCb")?.ok).toBe(true);
  });

  it("a newly made ESP-NOW link goes to the receiver's made-up MAC", () => {
    const s = pair();
    const [a, b] = s.nodes as [IotNode, IotNode];
    expect(newLink("x", a, b, "espnow", undefined, fakeMac(s, b.id)).peer).toBe("02:00:00:00:00:02");
    expect(newLink("x", a, b, "espnow").peer).toBe(ESPNOW_BROADCAST);
  });
});
