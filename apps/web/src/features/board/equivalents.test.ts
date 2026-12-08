import { describe, expect, it } from "vitest";
import type { Board } from "@/domain/board";
import type { TrackId } from "@/domain/lesson";
import { BOARDS } from "@/platform/board-registry";
import { trackOfLesson } from "@/content/tracks";
import { THEORY_MAP } from "@/features/theory/theory-map";
import { equivalentLessons, homeBoardOf } from "./equivalents";

const board = (id: string): Board => {
  const b = BOARDS.get(id);
  if (!b) throw new Error(id);
  return b;
};

describe("labs for another board", () => {
  it("knows which board a track is written for", () => {
    expect(homeBoardOf("idf", BOARDS.values())?.id).toBe("esp32-s3-devkitc1");
    expect(homeBoardOf("stm32", BOARDS.values())?.id).toBe("nucleo-g474re");
  });

  it("offers the active board's labs on the same theory, never another board's", () => {
    const onNucleo = equivalentLessons("ESP-25", board("nucleo-g474re"), THEORY_MAP, trackOfLesson);
    expect(onNucleo).toContain("ST-26");
    for (const id of onNucleo) expect(board("nucleo-g474re").tracks).toContain(trackOfLesson(id));
  });

  it("ranks the labs that share more units first", () => {
    const map = {
      links: [
        { course: "c", unit: "a", lessons: ["X", "B", "C"] },
        { course: "c", unit: "b", lessons: ["X", "C"] },
      ],
    };
    const tracks: Record<string, TrackId> = { X: "idf", B: "stm32", C: "stm32" };
    expect(equivalentLessons("X", board("nucleo-g474re"), map, (id) => tracks[id])).toEqual(["C", "B"]);
  });
});
