import { EIGHT_N_ONE } from "@firmlab/sim-core/serial";
import { describe, expect, it } from "vitest";
import { LINE_LAB_STEPS } from "@/content/guided/line-labs";
import { NETWORK_LABS } from "@/content/project-labs";
import { runExperiment } from "./emulator/uart-lab";
import { lineFacts, linkFacts, monitorFacts, motorFacts, radioFacts } from "./facts";
import { checkPasses } from "./guided";
import type { IotState } from "./iot";
import { IotNetwork } from "./iot-sim";

const passes = (lab: string, step: string, facts: string) => {
  const s = LINE_LAB_STEPS[lab]?.find((x) => x.id === step);
  if (s?.check.kind !== "state") throw new Error(`${lab} ${step} has no state check`);
  return checkPasses(s.check, { serial: "", facts });
};
const after = (iot: IotState, seconds: number, each?: (net: IotNetwork) => void) => {
  const net = new IotNetwork(iot);
  each?.(net);
  for (let i = 0; i < seconds * 4; i++) net.tick(250);
  return radioFacts(iot, net.view());
};
const at = (iot: IotState, id: string, x: number): IotState => ({ ...iot, nodes: iot.nodes.map((n) => (n.id === id ? { ...n, x } : n)) });

describe("the facts the guided steps look at (Línea T, T6)", () => {
  it("UNO-06: garbage, the real speed and too much clock error", () => {
    const uno = EIGHT_N_ONE(9615);
    expect(passes("UNO-06", "garbage", monitorFacts(uno, EIGHT_N_ONE(115200), true))).toBe(true);
    expect(passes("UNO-06", "garbage", monitorFacts(uno, EIGHT_N_ONE(9600), false))).toBe(false);
    expect(passes("UNO-06", "clock", monitorFacts(EIGHT_N_ONE(117647), EIGHT_N_ONE(115200), false))).toBe(true);
    const drift = (d: number) => {
      const x = { text: "Hola", tx: EIGHT_N_ONE(117647), rx: EIGHT_N_ONE(115200), drift: d, chip: "atmega328p", reads: true, sendBreak: false } as const;
      return lineFacts(x, runExperiment(x));
    };
    expect([0, 2, 8].map((d) => passes("UNO-06", "limit", drift(d)))).toEqual([false, false, true]);
  });

  it("ST-27: the FIFO overflows while nobody reads", () => {
    const fifo = (reads: boolean) => {
      const x = { text: "temperatura=21.5 C", tx: EIGHT_N_ONE(115200), rx: EIGHT_N_ONE(115200), drift: 0, chip: "stm32g474", reads, sendBreak: false } as const;
      return lineFacts(x, runExperiment(x));
    };
    expect([passes("ST-27", "fifo", fifo(false)), passes("ST-27", "reads", fifo(false)), passes("ST-27", "reads", fifo(true))]).toEqual([true, false, true]);
  });

  it("OBJ-07: a shaft coasts, brakes and turns back", () => {
    const m = (mode: "cw" | "ccw" | "stop" | "brake", rpm: number) => motorFacts({ mode, rpm, angleRad: 0, currentMa: 0 });
    expect(passes("OBJ-07", "ramp", m("cw", 198))).toBe(true);
    expect(passes("OBJ-07", "ramp", m("cw", 90))).toBe(false);
    expect(passes("OBJ-07", "coast", m("stop", 40))).toBe(false);
    expect(passes("OBJ-07", "coast", m("stop", 0.2))).toBe(true);
    expect(passes("OBJ-07", "brake", m("brake", 0))).toBe(true);
    expect(passes("OBJ-07", "reverse", m("ccw", -120))).toBe(true);
  });

  it("UNO-07: nothing crosses TX with TX; crossed, both ways without errors", () => {
    const way = (received: number, framing = 0) => ({ sent: received, received, lost: 0, errors: { framing, parity: 0, overrun: 0, break: 0 } });
    expect(passes("UNO-07", "straight", linkFacts("straight", null))).toBe(true);
    expect(passes("UNO-07", "cross", linkFacts(null, { a: way(12), b: way(10), skewMs: 0 }))).toBe(true);
    expect(passes("UNO-07", "cross", linkFacts(null, { a: way(12, 3), b: way(10), skewMs: 0 }))).toBe(false);
    expect(passes("UNO-07", "speed", linkFacts(null, { a: way(12, 3), b: way(10), skewMs: 0 }))).toBe(true);
  });

  it("IOT-10: good near, broken far, good again with 10 dB", () => {
    const iot = NETWORK_LABS["IOT-10"]?.() as IotState;
    expect(passes("IOT-10", "near", after(iot, 10))).toBe(true);
    expect(passes("IOT-10", "far", after(iot, 40))).toBe(false);
    expect(passes("IOT-10", "far", after(at(iot, "b", 60), 40))).toBe(true);
    expect(passes("IOT-10", "back", after(at(iot, "b", 60), 40))).toBe(false);
    expect(passes("IOT-10", "back", after(at(iot, "b", 12), 40))).toBe(true);
  });

  it("IOT-11: the hidden node collides; less traffic, or a closer place, brings it down", () => {
    const iot = NETWORK_LABS["IOT-11"]?.() as IotState;
    expect(passes("IOT-11", "collide", after(iot, 10))).toBe(true);
    expect(passes("IOT-11", "less", after(iot, 10))).toBe(false);
    const slower = after(iot, 60, (net) => {
      net.sendConfig("a", 2, 1000);
      net.tick(500);
      net.sendConfig("c", 3, 1000);
    });
    expect(passes("IOT-11", "less", slower)).toBe(true);
    const close = after(at(iot, "a", 450), 60);
    expect(Number(/collisions=(\d+)/.exec(close)?.[1])).toBeLessThan(20);
  });
});
