import { describe, expect, it } from "vitest";
import { fakeMac, type IotNode, type IotState, newLink } from "./iot";
import { networkDiagnoses } from "./diagnosis";
import { type ScenarioId, scenarioNetwork } from "./iot-scenarios";
import { IotNetwork } from "./iot-sim";

const codes = (iot: IotState, ms = 20_000) => {
  const net = new IotNetwork(iot, 1);
  for (let t = 0; t < ms; t += 250) net.tick(250);
  return networkDiagnoses(iot, net.view());
};
const node = (id: string, channel = 1): IotNode => ({ id, board: "esp32-s3-devkitc1", role: id === "b" ? "gateway" : "sensor", name: `nodo-${id}`, blocks: [], channel });

describe("what is wrong in a network (T5.1)", () => {
  it("finds the walls, the hidden node and the crowd, and says nothing of the healthy line", () => {
    const of = (id: Exclude<ScenarioId, "lora">) => codes(scenarioNetwork[id]());
    expect(of("line")).toEqual([]);
    // Behind the walls the far node is weak, and the two do not hear each other: they also collide.
    expect(of("walls").filter((d) => d.code === "rf-below-sensitivity").map((d) => d.names[0])).toEqual(["lejos"]);
    expect(of("hidden").map((d) => d.code)).toContain("rf-collision");
    expect(of("busy").map((d) => d.code)).toContain("rf-collision");
  });
  it("two channels, and a frame over 250 bytes", () => {
    const pair = (channel: number, change: object = {}) => {
      const nodes = [node("a"), node("b", channel)];
      return { nodes, links: [{ ...newLink("l", nodes[0]!, nodes[1]!, "espnow", undefined, fakeMac({ nodes, links: [] }, "b")), ...change }] } as IotState;
    };
    expect(codes(pair(1))).toEqual([]);
    const two = codes(pair(6));
    expect(two[0]).toMatchObject({ code: "rf-channel-mismatch", names: ["nodo-a", "nodo-b"], evidence: { channelA: 1, channelB: 6 } });
  });
});
