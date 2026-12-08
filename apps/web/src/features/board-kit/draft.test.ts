import { strToU8 } from "three/addons/libs/fflate.module.js";
import { describe, expect, it } from "vitest";
import { emptyDraft, kitPath, KitZipError, looseBoard, prune, slug, unzipKit, withFile, zipDraft, zipFiles } from "./draft";

describe("the wizard's draft", () => {
  it("makes ids and file paths that a kit accepts", () => {
    expect(slug("Mi Placa Señal v2!")).toBe("mi-placa-senal-v2");
    expect(kitPath("images", "Foto Superior.JPG")).toBe("images/foto-superior.jpg");
    expect(kitPath("docs", "../../etc/passwd")).toBe("docs/passwd");
  });

  it("keeps only the files board.json names", () => {
    const draft = emptyDraft("esp32s3");
    const board = { ...draft.board, images: { top: { file: "images/top.png", license: "CC0-1.0" } } };
    const withTop = withFile(draft, "images/top.png", new Blob(["x"]), { size: 1, width: 1600, height: 900 }, board);
    expect(Object.keys(withTop.files)).toEqual(["images/top.png"]);
    const replaced = prune({ ...withTop, board: { ...board, images: { top: { file: "images/other.png", license: "" } } } });
    expect(replaced.files).toEqual({});
    expect(replaced.measured).toEqual({});
  });

  it("writes a kit ZIP and reads it back", async () => {
    const draft = emptyDraft("esp32s3");
    const board = { ...draft.board, id: "demo", images: { top: { file: "images/top.svg", license: "CC0-1.0" } } };
    const full = withFile(draft, "images/top.svg", new Blob(["<svg/>"]), { size: 6 }, board);
    const back = unzipKit(await zipDraft({ ...full, pinsCsv: "header,position\nJ1,1\n" }));
    expect(back.board).toEqual(board);
    expect(back.pinsCsv).toBe("header,position\nJ1,1\n");
    expect(await back.files["images/top.svg"]?.text()).toBe("<svg/>");
  });

  it("removes a single top folder and refuses what is not a kit", () => {
    const zip = zipFiles({ "my-kit/board.json": strToU8('{"id":"x"}'), "my-kit/images/a.svg": strToU8("<svg/>") });
    expect(Object.keys(unzipKit(zip).files)).toEqual(["images/a.svg"]);
    expect(() => unzipKit(strToU8("nope"))).toThrow(KitZipError);
    expect(() => unzipKit(zipFiles({ "pins.csv": strToU8("") }))).toThrow("no-board-json");
    expect(() => unzipKit(zipFiles({ "board.json": strToU8("{") }))).toThrow("bad-board-json");
  });

  it("shows a wrong board.json without breaking the steps", () => {
    const board = looseBoard({ name: "X", headers: "J1", onboard: [{ kind: "led" }, 3], images: null, emulator: { engine: "qemu" } }, "esp32s3");
    expect(board.name).toBe("X");
    expect(board.headers).toHaveLength(1);
    expect(board.onboard).toEqual([{ kind: "led" }]);
    expect(board.images.top.file).toBe("");
    expect(board.emulator?.peripherals).toEqual({});
    expect(looseBoard("not an object", "esp32s3").mcu).toBe("esp32s3");
  });
});
