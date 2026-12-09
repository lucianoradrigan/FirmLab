import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decode, encode, jsonSize } from "./telemetry-codec";

// The blocks' golden vectors: the C codec and the Python one give these bytes; so must this one.
const golden = Object.fromEntries(
  readFileSync(resolve(process.cwd(), "../../packs/blocks/telemetry-proto/test/golden.txt"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(" ") as [string, string]),
);
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

const TELEMETRY = {
  node: "nodo-1",
  seq: 300,
  temperature_c: 21.5,
  humidity_pct: 45.25,
  pressure_hpa: 1013.25,
  acc_x_g: 0,
  acc_y_g: -0.5,
  acc_z_g: 1,
  config_version: 7,
  time_sent_us: 1767225600123456n,
};

describe("telemetry codec (TypeScript)", () => {
  it("gives the golden bytes of the C and Python codecs", () => {
    expect(hex(encode("telemetry", TELEMETRY))).toBe(golden.telemetry);
    expect(hex(encode("configAck", { node: "nodo-1", version: 7, applied: true }))).toBe(golden.config_ack);
    expect(
      hex(encode("config", { version: 7, protocol: 1, send_interval_ms: 1000, sleep_s: 30, window: 10, topic: "firmlab/nodo-1/telemetria" })),
    ).toBe(golden.config);
  });

  it("decodes them back, defaults included", () => {
    const { type, values } = decode(encode("telemetry", TELEMETRY));
    expect(type).toBe("telemetry");
    expect(values).toMatchObject({ node: "nodo-1", seq: 300, temperature_c: 21.5, acc_x_g: 0, time_sent_us: 1767225600123456n });
    expect(() => decode(Uint8Array.from([42]))).toThrow();
    expect(() => decode(Uint8Array.from([1, 0x1d, 0]))).toThrow();
  });

  it("is about three times smaller than the same values in JSON", () => {
    const pb = encode("telemetry", TELEMETRY).length;
    expect(jsonSize(TELEMETRY) / pb).toBeGreaterThan(2.5);
  });
});
