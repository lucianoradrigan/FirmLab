import { describe, expect, it } from "vitest";
import { type CalibrationFile, checkCalibration, lift, parseCalibration, sha256, toMm, toUnits } from "./calibrate";

const file = (extra: Partial<CalibrationFile> = {}): CalibrationFile => ({
  format: "embedded-ia-anchors",
  version: 1,
  boardId: "raspberry-pi-5",
  model: "/packs/boards/raspberry-pi-5/models/board.glb",
  modelSha256: "abc",
  anchors: [{ part: "pi5-usb", at: [36.85, 16, -1.1], normal: [0, 1, 0], node: "part:usb-a-lower" }],
  ...extra,
});

describe("calibration units", () => {
  it("turns scene units into mm and back, to 0.01 mm", () => {
    expect(toMm({ x: 3.6851, y: 1.6, z: -0.11 })).toEqual([36.85, 16, -1.1]);
    toUnits([36.85, 16, -1.1]).forEach((v, i) => expect(v).toBeCloseTo([3.685, 1.6, -0.11][i] ?? NaN));
  });

  it("lifts a point off its surface along the normal", () => {
    expect(lift([1, 2, 3], [0, 1, 0], 0.5)).toEqual([1, 2.5, 3]);
    expect(lift([1, 2, 3], null, 0.5)).toEqual([1, 2, 3]);
  });

  it("hashes bytes as hex SHA-256", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256(bytes.buffer)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("calibration files", () => {
  it("reads back what it writes and refuses anything else", () => {
    expect(parseCalibration(JSON.stringify(file()))).toEqual(file());
    expect(parseCalibration("not json")).toBeNull();
    expect(parseCalibration(JSON.stringify({ ...file(), version: 2 }))).toBeNull();
    expect(parseCalibration(JSON.stringify({ ...file(), anchors: [{ part: "x", at: [1, 2] }] }))).toBeNull();
  });

  it("warns when the board, the model or its nodes changed", () => {
    const now = {
      boardId: "raspberry-pi-5",
      modelSha256: "abc",
      parts: ["pi5-usb", "pi5-fan"],
      hasNode: (n: string) => n === "part:usb-a-lower",
    };
    expect(checkCalibration(file(), now)).toEqual([]);
    expect(checkCalibration(file({ modelSha256: "def" }), now)).toEqual([{ kind: "modelChanged" }]);
    expect(checkCalibration(file({ boardId: "arduino-uno-r3" }), now)).toEqual([
      { kind: "otherBoard", boardId: "arduino-uno-r3" },
    ]);
    const moved = file({ anchors: [{ part: "pi5-usb", at: [0, 0, 0], normal: null, node: "part:gone" }] });
    expect(checkCalibration(moved, now)).toEqual([{ kind: "missingNode", part: "pi5-usb", node: "part:gone" }]);
    const odd = file({ anchors: [{ part: "pi5-toaster", at: [0, 0, 0], normal: null, node: "" }] });
    expect(checkCalibration(odd, now)).toEqual([{ kind: "unknownPart", part: "pi5-toaster" }]);
  });
});
