import { describe, expect, it } from "vitest";
import type { Board } from "@/domain/board";
import { BOARDS } from "@/platform/board-registry";
import { thumbSource } from "./board-image";

describe("a board's picture", () => {
  it("is the image of its 3D model for the course boards", () => {
    for (const board of BOARDS.values()) expect(thumbSource(board).kind).toBe("render");
  });

  it("falls back to the photo, then the drawing, for a board a user added", () => {
    const base = BOARDS.get("arduino-uno-r3");
    if (!base) throw new Error("no Arduino pack");
    const withPhoto: Board = { ...base, id: "my-own-board", image: { src: "/api/boards/my-own-board/files/top.png", license: "CC-BY-4.0" } };
    expect(thumbSource(withPhoto)).toEqual({ kind: "photo", src: "/api/boards/my-own-board/files/top.png" });
    const bare: Board = { ...base, id: "my-own-board", image: undefined };
    expect(thumbSource(bare)).toEqual({ kind: "drawing" });
  });
});
