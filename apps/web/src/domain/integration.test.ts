import { describe, expect, it } from "vitest";
import {
  checkProject,
  currentIncrement,
  newProject,
  parseProjects,
  progressOf,
  type ProjectState,
  restoreSnapshot,
  saveSnapshot,
} from "./integration";

const state = (extra: Partial<ProjectState> = {}): ProjectState => ({
  boards: ["esp32", "pi5"],
  links: [{ from: "esp32", to: "pi5", bus: "wifi-mqtt" }],
  increments: [
    { id: "a", title: "Broker", notes: "", status: "done" },
    { id: "b", title: "Hello", notes: "", status: "doing" },
    { id: "c", title: "Telemetry", notes: "", status: "todo" },
  ],
  ...extra,
});
const isMpu = (id: string) => id.startsWith("pi");
const at = new Date("2026-12-07T12:00:00Z");

describe("integration projects", () => {
  it("counts progress and finds the increment to work on", () => {
    expect(progressOf(state())).toEqual({ done: 1, total: 3 });
    expect(currentIncrement(state())?.id).toBe("b");
    expect(currentIncrement(state({ increments: [] }))).toBeNull();
  });

  it("asks for a microcontroller, a microprocessor and links between its own boards", () => {
    expect(checkProject(state(), isMpu)).toEqual([]);
    expect(checkProject(state({ boards: ["esp32"], links: [] }), isMpu)).toEqual([{ kind: "noMpu" }]);
    expect(checkProject(state({ boards: ["pi5"], links: [] }), isMpu)).toEqual([{ kind: "noMcu" }]);
    expect(checkProject(state({ boards: ["esp32", "nucleo", "pi5"] }), isMpu)).toEqual([{ kind: "unlinked", board: "nucleo" }]);
    expect(checkProject(state({ links: [{ from: "pi5", to: "pi5", bus: "uart" }] }), isMpu)).toEqual([
      { kind: "selfLink", index: 0 },
      { kind: "unlinked", board: "esp32" },
      { kind: "unlinked", board: "pi5" },
    ]);
    expect(checkProject(state({ links: [{ from: "esp32", to: "zero", bus: "uart" }] }), isMpu)).toContainEqual({
      kind: "strayLink",
      index: 0,
    });
  });

  it("saves an increment as a copy and goes back to it", () => {
    const p = newProject("Gateway", state(), at);
    const saved = saveSnapshot(p, "Hello works", at);
    expect(saved.snapshots).toHaveLength(1);
    const later = { ...saved, increments: saved.increments.map((i) => ({ ...i, status: "done" as const })) };
    // The saved copy did not change with the project.
    expect(progressOf(later.snapshots[0]?.state ?? state())).toEqual({ done: 1, total: 3 });
    const back = restoreSnapshot(later, saved.snapshots[0]?.id ?? "", at);
    expect(progressOf(back)).toEqual({ done: 1, total: 3 });
    expect(back.snapshots).toHaveLength(1);
    expect(restoreSnapshot(later, "missing")).toBe(later);
  });

  it("reads back stored projects and drops what is not one", () => {
    const p = newProject("Gateway", state(), at, "mqtt-gateway");
    expect(parseProjects(JSON.parse(JSON.stringify([p, { id: 1 }, "x"])))).toEqual([p]);
    expect(parseProjects("not a list")).toEqual([]);
  });
});

describe("projects saved before parts and code", () => {
  it("still parse, and a restore brings back the snapshot's parts", () => {
    const old = { id: "x", name: "Old", created: "t", updated: "t", boards: ["esp32"], links: [{ from: "a", to: "b", bus: "uart" }], increments: [], snapshots: [] };
    const [p] = parseProjects([old]);
    expect(p?.parts).toBeUndefined();
    if (!p) return;
    const snap = saveSnapshot(p, "before parts", at);
    const withParts = { ...snap, parts: [{ id: "q", module: "led", board: "esp32", pins: { ANODE: "4" } }] };
    const saved = saveSnapshot(withParts, "with parts", at);
    expect(saved.snapshots[0]?.state.parts).toHaveLength(1);
    const back = restoreSnapshot(saved, snap.snapshots[0]?.id ?? "", at);
    expect(back.parts).toBeUndefined();
  });
});

describe("schema 1 → 2 (Etapa 16.6)", () => {
  const v1 = {
    id: "m",
    name: "Gateway",
    created: "t",
    updated: "t",
    boards: ["esp32-s3-devkitc1", "raspberry-pi-5"],
    links: [{ from: "raspberry-pi-5", to: "esp32-s3-devkitc1", bus: "wifi-mqtt" }],
    increments: [],
    snapshots: [],
  };

  it("turns a Wi-Fi/MQTT link into an IoT network and keeps everything else", () => {
    const [p] = parseProjects([v1]);
    expect(p?.schema).toBe(2);
    expect(p?.links).toEqual(v1.links);
    expect(p?.iot?.nodes.map((n) => [n.board, n.role, n.name])).toEqual([
      ["raspberry-pi-5", "gateway", "gateway"],
      ["esp32-s3-devkitc1", "sensor", "nodo-1"],
      ["virtual-broker", "broker", "broker"],
    ]);
    // The sensor publishes, the gateway subscribes, whichever way the old link was drawn.
    expect(p?.iot?.links).toMatchObject([
      { from: "n-esp32-s3-devkitc1", to: "n-raspberry-pi-5", protocol: "mqtt", broker: "n-broker", topic: "firmlab/nodo-1/telemetria", qos: 1 },
    ]);
    expect(parseProjects([p])).toEqual([p]);
  });

  it("marks a project without MQTT as schema 2 and adds no network", () => {
    const [p] = parseProjects([{ ...v1, links: [{ from: "a", to: "b", bus: "uart" }] }]);
    expect(p?.schema).toBe(2);
    expect(p?.iot).toBeUndefined();
  });
});
