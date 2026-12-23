import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLIENT_TYPES, FEATURE_OF, SERVER_TYPES, ServerMessageSchema } from "./protocol.ts";

const pin = (state: unknown) => ({ v: 1, type: "pin", pin: "48", state, at: 1 });

describe("protocol", () => {
  it("carries an addressable LED's colour", () => {
    expect(ServerMessageSchema.safeParse(pin({ kind: "rgb", r: 255, g: 16, b: 0 })).success).toBe(true);
  });

  it("rejects a colour outside 0..255 or not whole", () => {
    expect(ServerMessageSchema.safeParse(pin({ kind: "rgb", r: 256, g: 0, b: 0 })).success).toBe(false);
    expect(ServerMessageSchema.safeParse(pin({ kind: "rgb", r: 1.5, g: 0, b: 0 })).success).toBe(false);
  });
});

// Línea T, T0.1: the runner relays only the types on its lists (emulate.py), so a type added on one
// side alone is lost in silence, and one that a 0.28 page does not know would end its session.
describe("the protocol's types, here and in the runner", () => {
  const python = readFileSync(new URL("../../../apps/runner/firmlab_runner/emulate.py", import.meta.url), "utf8");
  const quoted = (text: string) => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
  const pySet = (name: string) => {
    const body = new RegExp(`^${name} = \\{([^}]*)\\}`, "m").exec(python)?.[1];
    if (body === undefined) throw new Error(`${name} is not a set literal in emulate.py`);
    return quoted(body).sort();
  };
  // Only the engines in the browser: the power meter; the runner answers `load` itself, a server
  // emulator needs no `stop`, only avr8js runs parts next to the CPU (`device`), and only the Uno and
  // the Pi talk to another board (`uart-tx`, T3.5).
  const BROWSER_SERVER = ["power", "uart-tx"];
  const NOT_RELAYED = ["load", "stop", "device", "uart-open", "uart-rx"];
  /** The server's types as FirmLab 0.28.4 knew them. This list never changes. */
  const V028 = ["ready", "serial", "pin", "speed", "status", "i2c-log", "power", "spi-log", "display", "device"];

  it("the runner relays every type but the browser engines' own", () => {
    expect(pySet("SERVER_TYPES")).toEqual([...SERVER_TYPES].filter((t) => !BROWSER_SERVER.includes(t)).sort());
    expect(pySet("CLIENT_TYPES")).toEqual([...CLIENT_TYPES].filter((t) => !NOT_RELAYED.includes(t)).sort());
    for (const t of pySet("EARLY_TYPES")) expect(pySet("CLIENT_TYPES")).toContain(t);
  });

  it("every server type added after 0.28 has a feature, the same on both sides", () => {
    for (const t of V028) expect(SERVER_TYPES.has(t), t).toBe(true);
    expect(Object.keys(FEATURE_OF).sort()).toEqual([...SERVER_TYPES].filter((t) => !V028.includes(t)).sort());
    const body = /^FEATURE_OF: dict\[str, str\] = \{([^}]*)\}/m.exec(python)?.[1];
    const pairs = quoted(body ?? "missing");
    expect(body).toBeDefined();
    const theirs = Object.fromEntries(pairs.flatMap((k, i) => (i % 2 ? [] : [[k, pairs[i + 1]]])));
    expect(theirs).toEqual(Object.fromEntries(Object.entries(FEATURE_OF).filter(([t]) => !BROWSER_SERVER.includes(t))));
  });
});
