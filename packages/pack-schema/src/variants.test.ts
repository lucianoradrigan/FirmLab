import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BlockPackSchema } from "./block.ts";
import { FRAMEWORKS, nativeFramework, TOPICS, usable, VariantsPackSchema } from "./variants.ts";

// Etapa 22: packs/firmware/variants.json (docs/paridad-frameworks.md) y las variantes que declaran
// los bloques.
const repo = new URL("../../../", import.meta.url);
const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, repo), "utf8"));
const pack = VariantsPackSchema.parse(read("packs/firmware/variants.json"));
const boards = new Set(readdirSync(new URL("packs/boards/", repo)).filter((d) => !d.startsWith("_")));
const variants = pack.topics.flatMap((t) => t.variants.map((v) => ({ topic: t.topic, ...v })));

describe("packs/firmware/variants.json", () => {
  it("has every topic once, each with every framework in a row", () => {
    expect(pack.topics.map((t) => t.topic)).toEqual([...TOPICS]);
    for (const t of pack.topics) expect(new Set(t.variants.map((v) => v.framework)), t.topic).toEqual(new Set(FRAMEWORKS));
  });

  it("points at boards and files that exist", () => {
    for (const v of variants) {
      expect(boards, `${v.topic} ${v.framework}`).toContain(v.board);
      for (const f of v.files) expect(existsSync(new URL(f, repo)), f).toBe(true);
    }
  });

  it("names a lab whenever the variant exists, and none when it does not", () => {
    for (const v of variants) {
      if (usable(v)) expect(v.lab, `${v.topic} ${v.framework} ${v.board}`).toBeTruthy();
      if (v.status === "none") expect(v.files, `${v.topic} ${v.framework}`).toEqual([]);
    }
  });

  it("explains every ⚠️ and ❌", () => {
    for (const v of variants.filter((x) => x.status === "adapt" || x.status === "none")) {
      expect(v.notes?.es, `${v.topic} ${v.framework}`).toBeTruthy();
    }
  });

  it("lists the labs added in Etapas 22 and 23 with their own pack folder", () => {
    const added = variants.filter((v) => v.status === "added");
    expect(added.length).toBeGreaterThanOrEqual(13 + 2 + 6 * 3);
    // Etapa 23: the Uno's project labs live in its own pack; ESP-NOW in ESP-IDF is a block.
    const PACK: Partial<Record<string, string>> = { "arduino-avr": "arduino-uno-r3", "esp32-arduino": "esp32-arduino", "stm32-arduino": "nucleo-g474re-arduino" };
    for (const v of added) {
      const dir = PACK[v.framework];
      if (dir) expect(existsSync(new URL(`packs/firmware/${dir}/labs/${v.lab}/src/main.cpp`, repo)), v.lab).toBe(true);
      else expect(v.files.length, `${v.topic} ${v.framework}`).toBeGreaterThan(0);
    }
  });

  it("builds each project lab from one main.cpp in the Uno, Arduino-ESP32 and STM32duino packs", () => {
    for (const lab of ["OBJ-01", "OBJ-02", "OBJ-03", "OBJ-04", "OBJ-05", "OBJ-06"]) {
      const [uno, esp, st] = ["arduino-uno-r3", "esp32-arduino", "nucleo-g474re-arduino"].map((p) => readFileSync(new URL(`packs/firmware/${p}/labs/${lab}/src/main.cpp`, repo), "utf8"));
      expect(esp, lab).toBe(uno);
      expect(st, lab).toBe(uno);
    }
  });
});

describe("block variants", () => {
  it("are optional: a block without them still parses, and the bme688 declares its four", () => {
    const blocks = readdirSync(new URL("packs/blocks/", repo), { withFileTypes: true }).filter((d) => d.isDirectory());
    const parsed = blocks.map((d) => BlockPackSchema.parse(read(`packs/blocks/${d.name}/block.json`)));
    expect(parsed.filter((b) => !b.variants).length).toBeGreaterThan(0);
    const bme = parsed.find((b) => b.id === "bme688");
    expect(bme?.variants?.map((v) => v.framework).sort()).toEqual(["arduino-avr", "esp32-arduino", "esp32-idf", "stm32-arduino"]);
  });
});

describe("nativeFramework (a lab without variants keeps its framework)", () => {
  it("follows the board's family", () => {
    expect(nativeFramework("atmega328p", false)).toBe("arduino-avr");
    expect(nativeFramework("esp32s3", false)).toBe("esp32-idf");
    expect(nativeFramework("stm32g474", false)).toBe("stm32-hal");
    expect(nativeFramework("bcm2712", true)).toBe("rpi-python");
    expect(nativeFramework("rp2040", false)).toBeNull();
  });
});

describe("lessons and topics", () => {
  it("puts each lesson in one topic only, so a lesson page has one set of variants", () => {
    const all = pack.topics.flatMap((t) => t.lessons);
    expect(all.length).toBe(new Set(all).size);
  });
});

describe("docs/paridad-frameworks.md", () => {
  const EMOJI = { ok: "✅", added: "➕", unverified: "🟡", adapt: "⚠️", none: "❌" } as const;
  const RANK = ["ok", "added", "unverified", "adapt", "none"] as const;
  const doc = readFileSync(new URL("docs/paridad-frameworks.md", repo), "utf8");

  it.each(pack.topics.map((t) => [t.title.es, t] as const))("row «%s» says what variants.json says", (title, topic) => {
    const row = doc.split("\n").find((l) => l.startsWith(`| ${title} |`));
    expect(row, title).toBeTruthy();
    const cells = (row ?? "").split("|").slice(2, -1).map((c) => c.trim());
    FRAMEWORKS.forEach((fw, i) => {
      const states = [...new Set(topic.variants.filter((v) => v.framework === fw).map((v) => v.status))].sort(
        (a, b) => RANK.indexOf(a) - RANK.indexOf(b),
      );
      const shown = states.filter((s) => s === "ok" || s === "added" || s === "unverified");
      const expected = (shown.length ? shown : states.slice(0, 1)).map((s) => EMOJI[s]).join(" ");
      expect(cells[i]?.startsWith(expected), `${title} ${fw}: «${cells[i]}» vs ${expected}`).toBe(true);
    });
  });
});
