import { describe, expect, it } from "vitest";
import { ServerMessageSchema } from "./protocol.ts";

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
