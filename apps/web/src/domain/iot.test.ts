import { describe, expect, it } from "vitest";
import {
  addBlock,
  checkIot,
  describeIot,
  type IotNode,
  type IotState,
  newLink,
  nextName,
  removeNode,
  topicMatches,
  validFilter,
  VIRTUAL_BROKER,
} from "./iot";

const node = (id: string, role: IotNode["role"], board = "esp32-s3-devkitc1"): IotNode => ({ id, board, role, name: id, blocks: [] });
const s1 = node("nodo-1", "sensor");
const gw = node("gateway", "gateway", "raspberry-pi-5");
const br = node("broker", "broker", VIRTUAL_BROKER);
const network = (): IotState => ({ nodes: [s1, gw, br], links: [newLink("l1", s1, gw, "mqtt", br)] });

describe("MQTT topic filters", () => {
  it("match with + and # as MQTT 3.1.1 says", () => {
    expect(topicMatches("firmlab/+/telemetria", "firmlab/nodo-1/telemetria")).toBe(true);
    expect(topicMatches("firmlab/+/telemetria", "firmlab/a/b/telemetria")).toBe(false);
    expect(topicMatches("firmlab/#", "firmlab")).toBe(true);
    expect(topicMatches("firmlab/#", "firmlab/x/y")).toBe(true);
    expect(topicMatches("#", "$SYS/broker")).toBe(false);
    expect(topicMatches("a/b", "a/b/c")).toBe(false);
    expect(validFilter("a/#/b")).toBe(false);
    expect(validFilter("a/b+")).toBe(false);
  });
});

describe("IoT checks", () => {
  it("a sensor publishing to a gateway through a broker is fine", () => {
    expect(checkIot(network())).toEqual([]);
  });

  it("finds what would fail before anything runs", () => {
    const s = network();
    const bad: IotState = {
      nodes: [...s.nodes, node("nodo-1", "sensor"), node("gw2", "gateway")],
      links: [
        { ...newLink("l1", s1, gw, "mqtt", br), filter: "firmlab/+/config" },
        { ...newLink("l2", s1, gw, "mqtt"), topic: "a/+" },
        { ...newLink("l3", s1, gw, "udp"), port: 70000 },
        { ...newLink("l4", gw, s1, "ble"), service: "180f", format: "csv" },
        { ...newLink("l5", s1, br, "tcp"), intervalMs: 10 },
        { ...newLink("l6", s1, gw, "tcp"), to: "ghost" },
      ],
    };
    const kinds = checkIot(bad).map((w) => w.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "filterMismatch",
        "noBroker",
        "badTopic",
        "badPort",
        "badUuid",
        "formatSize",
        "brokerEndpoint",
        "fastInterval",
        "unknownNode",
        "duplicateName",
        "idleGateway",
      ]),
    );
    expect(checkIot({ nodes: [s1, br], links: [] }).map((w) => w.kind)).toEqual(["silentSensor", "unusedBroker"]);
  });

  it("names, blocks and removal keep the network consistent", () => {
    expect(nextName(network(), "sensor")).toBe("nodo-2");
    expect(nextName({ nodes: [], links: [] }, "gateway")).toBe("gateway");
    const withBlock = addBlock(addBlock(network(), "nodo-1", "bme688"), "nodo-1", "bme688");
    expect(withBlock.nodes[0]?.blocks).toEqual(["bme688"]);
    expect(removeNode(network(), "broker").links).toEqual([]);
    expect(describeIot(network())).toContain("nodo-1 → gateway: MQTT via broker, topic firmlab/nodo-1/telemetria (filter firmlab/+/telemetria), QoS 1");
  });
});
