import { fakeMac, type IotLink, type IotNode, type IotState, newLink, VIRTUAL_BROKER } from "./iot";

// Línea T, T4.9: five radio situations with a fixed seed, to open next to a project without touching
// it. The numbers of the places are typical, as everywhere on the radio map.

export const SCENARIOS = ["line", "walls", "hidden", "busy", "lora"] as const;
export type ScenarioId = (typeof SCENARIOS)[number];

const ESP = "esp32-s3-devkitc1";
const node = (id: string, role: IotNode["role"], name: string, x: number, y = 0): IotNode => ({ id, board: ESP, role, name, blocks: [], x, y });
const far = (l: IotLink, change: Partial<IotLink>): IotLink => ({ ...l, reach: "distance", ...change });

function line(): IotState {
  const a = node("a", "sensor", "nodo-1", 0);
  const b = node("b", "gateway", "pantalla", 10);
  const peer = fakeMac({ nodes: [a, b], links: [] }, "b");
  return { nodes: [a, b], links: [far(newLink("l1", a, b, "espnow", undefined, peer), { intervalMs: 500 })], radio: { env: "free", seed: 1 } };
}

function walls(): IotState {
  const near = node("a", "sensor", "cerca", 8);
  const away = node("b", "sensor", "lejos", 60, 45);
  const gw = node("gw", "gateway", "gateway", -3);
  const br: IotNode = { id: "br", board: VIRTUAL_BROKER, role: "broker", name: "broker", blocks: ["mosquitto-broker"] };
  return {
    nodes: [near, away, gw, br],
    links: [near, away].map((n) => far(newLink(`l-${n.id}`, n, gw, "mqtt", br), { qos: 0, intervalMs: 500 })),
    // Several walls (20 dB), and no shadowing, so that what is seen is the distance and the walls.
    radio: { env: "walls", sigmaDb: 0, extraLossDb: 20, seed: 1 },
  };
}

function hidden(): IotState {
  const a = node("a", "sensor", "oeste", -500);
  const c = node("c", "sensor", "este", 500);
  const gw = node("gw", "gateway", "gateway", 0, 200);
  return {
    nodes: [a, c, gw],
    links: [a, c].map((n) => far(newLink(`l-${n.id}`, n, gw, "udp"), { format: "json", intervalMs: 200 })),
    radio: { env: "outdoor", sigmaDb: 0, seed: 1 },
  };
}

function busy(): IotState {
  const gw = node("gw", "gateway", "gateway", 0, 3);
  const nodes = Array.from({ length: 24 }, (_, i) => {
    const angle = (i * 2 * Math.PI) / 24;
    const at = (v: number) => Math.round(v * 10) / 10 + 0;
    return node(`n${i + 1}`, "sensor", `nodo-${i + 1}`, at(12 * Math.cos(angle)), at(7 * Math.sin(angle)));
  });
  return {
    nodes: [...nodes, gw],
    links: nodes.map((n) => far(newLink(`l-${n.id}`, n, gw, "udp"), { format: "json", intervalMs: 100 })),
    radio: { env: "indoor", sigmaDb: 0, seed: 1 },
  };
}

/** The scenarios that are a network; "lora" is the explorer with LORA_SCENARIO. */
export const scenarioNetwork: Readonly<Record<Exclude<ScenarioId, "lora">, () => IotState>> = { line, walls, hidden, busy };
export const LORA_SCENARIO = { mode: { sf: 12, bandwidthHz: 125_000, cr: 5 }, env: "outdoor", distanceM: 16_000, bytes: 24 } as const;
