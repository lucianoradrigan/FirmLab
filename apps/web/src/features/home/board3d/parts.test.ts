import { describe, expect, it } from "vitest";
import type { ActiveLesson, LessonEntry } from "@/domain/lesson";
import type { Board } from "@/domain/board";
import { defaultBoard } from "@/platform/board-registry";
import { boardParts, type PartId, partLessons } from "./parts";

const PARTS = boardParts(defaultBoard);

const lesson = (id: string, extra: Partial<ActiveLesson> = {}): ActiveLesson => ({
  kind: "lesson",
  id,
  track: "intro",
  title: id,
  heading: id,
  status: "built",
  steps: [],
  ...extra,
});

describe("partLessons", () => {
  const lessons: LessonEntry[] = [
    lesson("01", {
      usb: true,
      cmd: "pio run -e 01-hello",
      pins: [{ pin: "48", role: "RGB", side: "R" }],
    }),
    lesson("02", { cmd: "pio run -e 02-led", pins: [{ pin: "4", role: "LED +", side: "L" }] }),
    lesson("03b", {
      variants: [
        { key: "v1", label: "BOOT", short: "", pins: [{ pin: "0", role: "BTN", side: "R" }] },
      ],
    }),
    lesson("W1", { track: "wifi" }),
    { kind: "planned", id: "W9", track: "wifi", title: "x", status: "planned" },
  ];
  const ids = (id: PartId) => {
    const part = PARTS.find((p) => p.id === id);
    if (!part) throw new Error(`no part ${id}`);
    return partLessons(part, lessons).map((l) => l.id);
  };

  it("finds a part's lessons from their pins, flags, firmware and theme", () => {
    expect(ids("rgb")).toEqual(["01"]);
    expect(ids("usb")).toEqual(["01"]);
    expect(ids("headers")).toEqual(["02", "03b"]);
    expect(ids("buttons")).toEqual(["03b"]);
    expect(ids("module")).toEqual(["01", "02"]);
    expect(ids("antenna")).toEqual(["W1"]);
  });

  it("has one callout per part", () => {
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
  });

  it("rejects a pack part the 3D model or the parts library cannot draw", () => {
    const withPart = (id: string, icon: string): Board => ({
      ...defaultBoard,
      parts: [{ id, icon, side: "left", uses: {} }],
    });
    expect(() => boardParts(withPart("fan", "usbc"))).toThrow(/no part "fan"/);
    expect(() => boardParts(withPart("usb", "teapot"))).toThrow(/no part drawing "teapot"/);
  });
});

describe("every board pack's parts", () => {
  it("fit its 3D model, and have a callout in English and Spanish", async () => {
    const { BOARDS } = await import("@/platform/board-registry");
    const en = (await import("@/locales/en/home.json")).default.board.parts;
    const es = (await import("@/locales/es/home.json")).default.board.parts;
    for (const board of BOARDS.values())
      for (const part of boardParts(board)) {
        expect(en, `${board.id}/${part.id}`).toHaveProperty(part.id);
        expect(es, `${board.id}/${part.id}`).toHaveProperty(part.id);
      }
  });
});
