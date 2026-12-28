import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { connectPart } from "../connections/autowire";
import type { Part } from "../integration";
import { busSensors } from "./bus-sensors";

const S3 = "esp32-s3-devkitc1";
const part = (module: string, more: Partial<Part> = {}): Part => ({ id: module, module, board: S3, pins: { SDA: "8", SCL: "9" }, ...more });
const on = (...parts: Part[]) => busSensors(parts, S3, (id) => catalog.module(id));

describe("the sensors on a project's bus", () => {
  it("a part at its usual address, which it does not carry, is there at the address the code uses", () => {
    const wired = connectPart({ boards: [S3], links: [], parts: [] } as never, catalog, part("bme688"));
    expect(wired.address).toBeUndefined();
    expect(on(part("bme688"))).toEqual([{ model: "bme688", address: 0x77, values: { celsius: 22.5, hpa: 1013.25, rh: 45 } }]);
  });
  it("one moved to its other address is at that one", () => expect(on(part("bme688", { address: 0x76 }))[0]?.address).toBe(0x76));
  it("leaves out other boards' parts, parts without a model and those that run as devices", () => {
    expect(on(part("bme688", { board: "raspberry-pi-5" }), part("st7789"), part("tmp102"))).toEqual([]);
  });
});
