import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as z from "zod/mini";
import { BlockPackSchema } from "./block.ts";
import { BoardPackSchema } from "./board.ts";
import { ChipContentSchema } from "./chip.ts";
import { ComponentPackSchema } from "./component.ts";
import { validateKit } from "./kit.ts";
import { type McuPack, McuPackSchema } from "./mcu.ts";
import { ModulePackSchema } from "./module.ts";
import { gitKitBoard } from "./platform.ts";
import { ProtocolPackSchema } from "./protocol.ts";

const root = new URL("../../../packs/", import.meta.url);
const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, root), "utf8"));
const dirs = (rel: string) =>
  readdirSync(new URL(rel, root), { withFileTypes: true })
    // "_template" is a board kit to copy (docs/board-kit.md), not a pack.
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name);

describe("the packs in packs/", () => {
  const isKit = (id: string) => (read(`boards/${id}/board.json`) as { kit?: number }).kit === 1;
  const mcuPacks = () =>
    new Map<string, McuPack>(dirs("mcus/").map((m) => [m, McuPackSchema.parse(read(`mcus/${m}/mcu.json`))]));
  const kitFiles = (id: string) => {
    const out: Record<string, { size: number }> = {};
    for (const sub of ["images", "models", "docs"]) {
      const dir = new URL(`boards/${id}/${sub}/`, root);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) out[`${sub}/${f}`] = { size: statSync(new URL(f, dir)).size };
    }
    return out;
  };

  // Etapa 11.1: a board kept as a kit (`"kit": 1`) passes every check the wizard and the API run,
  // and with its platform.json becomes a valid board pack.
  it.each(dirs("boards/").filter(isKit))("board kit %s is valid and becomes a board pack", (id) => {
    const pinsCsv = readFileSync(new URL(`boards/${id}/pins.csv`, root), "utf8");
    const mcus = mcuPacks();
    const others = new Set(dirs("boards/").filter((b) => b !== id));
    const report = validateKit({ board: read(`boards/${id}/board.json`), pinsCsv, files: kitFiles(id), mcus, takenIds: others });
    expect(report.issues).toEqual([]);
    const platform = existsSync(new URL(`boards/${id}/platform.json`, root)) ? read(`boards/${id}/platform.json`) : undefined;
    const board = gitKitBoard(id, read(`boards/${id}/board.json`), pinsCsv, platform, mcus, (f) => f);
    if (board.tracks.length > 0) expect(() => BoardPackSchema.parse(board)).not.toThrow();
  });

  it.each(dirs("boards/").filter((id) => !isKit(id)))("board %s is valid and points at an existing microcontroller", (id) => {
    const board = BoardPackSchema.parse(read(`boards/${id}/board.json`));
    expect(board.id).toBe(id);
    expect(dirs("mcus/")).toContain(board.mcu);
    const pins = board.headers.flatMap((h) => h.pins);
    const classified = Object.values(board.pinClasses).flat();
    for (const pin of classified) expect(pins, `pinClasses names "${pin}"`).toContain(pin);
    for (const pin of Object.keys(board.pinLabels)) expect(pins, `pinLabels names "${pin}"`).toContain(pin);
  });

  // A microcontroller folder may have no chip.json yet (no interactive datasheet): only a README.
  const withChip = dirs("mcus/").filter((mcu) => existsSync(new URL(`mcus/${mcu}/chip.json`, root)));
  it.each(withChip)("microcontroller %s has valid chip content", (mcu) => {
    expect(() => ChipContentSchema.parse(read(`mcus/${mcu}/chip.json`))).not.toThrow();
  });

  it.each(dirs("mcus/"))("microcontroller %s has a valid MCU pack, one row per pin", (mcu) => {
    const pack = McuPackSchema.parse(read(`mcus/${mcu}/mcu.json`));
    expect(pack.id).toBe(mcu);
    const names = pack.pins.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  // Etapa 13.9: every chip.json is self-consistent: its pins follow mcu.json, what it points to
  // exists, and each citation's document letter names a document the chip lists.
  it.each(withChip)("chip %s is consistent with its MCU pack and its own references", (mcu) => {
    const chip = ChipContentSchema.parse(read(`mcus/${mcu}/chip.json`));
    const pack = McuPackSchema.parse(read(`mcus/${mcu}/mcu.json`));
    expect(chip.pins.map((p) => p.name ?? `GPIO${p.gpio}`)).toEqual(pack.pins.map((p) => p.name));
    const gotchas = new Set(chip.gotchas.map((g) => g.id));
    const blocks = new Set(chip.blocks.map((b) => b.id));
    const gpios = new Set(chip.pins.map((p) => p.gpio));
    for (const pin of chip.pins) for (const g of pin.gotchas ?? []) expect(gotchas, `pin ${pin.gpio}`).toContain(g);
    for (const g of chip.gotchas) {
      for (const pin of g.pins ?? []) expect(gpios, g.id).toContain(pin);
      for (const b of g.blocks ?? []) expect(blocks, g.id).toContain(b);
    }
    const docs = chip.about.docs;
    if (docs) {
      const letters = JSON.stringify(chip).matchAll(/"doc":"([A-Z])"/g);
      for (const [, letter] of letters) expect(Object.keys(docs), mcu).toContain(letter);
    }
  });

  it("the ESP32-S3 MCU pack lists the same GPIOs as its chip atlas", () => {
    const pack = McuPackSchema.parse(read("mcus/esp32s3/mcu.json"));
    const chip = ChipContentSchema.parse(read("mcus/esp32s3/chip.json"));
    expect(pack.pins.map((p) => p.name)).toEqual(chip.pins.map((p) => `GPIO${p.gpio}`));
  });

  const boardOf = (id: string) =>
    isKit(id)
      ? gitKitBoard(
          id,
          read(`boards/${id}/board.json`),
          readFileSync(new URL(`boards/${id}/pins.csv`, root), "utf8"),
          existsSync(new URL(`boards/${id}/platform.json`, root)) ? read(`boards/${id}/platform.json`) : undefined,
          mcuPacks(),
          (f) => f,
        )
      : BoardPackSchema.parse(read(`boards/${id}/board.json`));

  it.each(dirs("boards/"))("board %s only names pins its microcontroller has", (id) => {
    const board = boardOf(id);
    const mcu = McuPackSchema.parse(read(`mcus/${board.mcu}/mcu.json`));
    const known = new Set(mcu.pins.map((p) => p.name));
    // ESP32 packs name GPIOs by number ("4"); STM32 packs by port ("PA5"). The rest are power,
    // ground, reset and the like.
    const gpio = board.headers
      .flatMap((h) => h.pins)
      .map((pin) => (/^\d+$/.test(pin) ? `GPIO${pin}` : pin))
      .filter((pin) => /^(GPIO\d+|P[A-K]\d+)$/.test(pin));
    expect(gpio.length).toBeGreaterThan(0);
    for (const pin of gpio) expect(known, `${id}: ${pin}`).toContain(pin);
  });

  it.each(dirs("mcus/"))("microcontroller folder %s explains itself or has chip content", (mcu) => {
    const has = (f: string) => existsSync(new URL(`mcus/${mcu}/${f}`, root));
    expect(has("chip.json") || has("README.md")).toBe(true);
  });

  const has = (rel: string) => existsSync(new URL(rel, root));
  it.each(dirs("components/").filter((id) => has(`components/${id}/component.json`)))("component %s is valid, with one row per package pin", (id) => {
    const part = ComponentPackSchema.parse(read(`components/${id}/component.json`));
    expect(part.id).toBe(id);
    const numbers = part.pins.map((p) => p.number).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: part.package.pins }, (_, i) => i + 1));
  });

  // Etapa 13.6: every part folder is a KiCad part, a project part, or both.
  it.each(dirs("components/"))("part %s has a component.json or a module.json", (id) => {
    expect(has(`components/${id}/component.json`) || has(`components/${id}/module.json`)).toBe(true);
  });

  it.each(dirs("components/").filter((id) => has(`components/${id}/module.json`)))("project part %s is valid and cites its facts", (id) => {
    const part = ModulePackSchema.parse(read(`components/${id}/module.json`));
    expect(part.id).toBe(id);
    // A specific part names its datasheet; a generic one (a button, an LED) says it is generic.
    expect(part.generic || part.datasheet !== null).toBe(true);
    if (part.i2c) {
      expect(part.bus).toBe("i2c");
      expect(part.i2c.addresses).toContain(part.i2c.default);
    }
    if (part.supply) expect(part.supply.min).toBeLessThanOrEqual(part.supply.max);
    // Etapa 23.1: a generic part, or one whose sheet could not be read, says what is «por verificar».
    if (part.datasheet === null && part.simulation.part) expect(part.verify, id).toBeDefined();
    if (part.load?.perUnitMa !== undefined) expect(part.load.supply).toBe("separate");
    for (const o of part.onboard ?? []) {
      // The point of the board explorer (board.json anchors) that shows the part.
      const board = read(`boards/${o.board}/board.json`) as { anchors?: { part?: string }[] };
      expect(board.anchors?.some((x) => x.part === o.point), `${id} on ${o.board}`).toBe(true);
    }
  });

  // C3.10: a source of the bench's models was opened on a date, or the reason why not is written.
  it("every source of the bench's models was opened, or says why it could not be", () => {
    type Source = { doc: string; que: string; url?: string; opened?: string; pagina?: string; reason?: string };
    type Cited = Record<string, { status: string; sources: Source[] }>;
    const citas = (read("bench/citas.json") as { parts: Cited }).parts;
    const parts = (read("bench/parts.json") as { parts: Record<string, { base: string; status: string; sources: Source[] }> }).parts;
    for (const [id, part] of Object.entries(parts)) {
      const cited = citas[id] ?? citas[part.base];
      if (!cited) {
        expect(part.status, `${id}: put what its source says in bench/citas.json`).not.toBe("por verificar");
        continue;
      }
      expect({ status: part.status, sources: part.sources }, `${id}: parts.json is not what citas.json says`).toEqual(cited);
      for (const s of cited.sources) {
        if (s.opened) expect([s.url?.startsWith("https://"), /^\d{4}-\d\d-\d\d$/.test(s.opened), (s.pagina ?? "-") !== "-"], `${id}: ${s.doc}`).toEqual([true, true, true]);
        else expect(s.reason, `${id}: ${s.doc}`).toBeTruthy();
      }
    }
  });

  // Etapa 23.1: the eight parts of the stage, each with its safety notes and its behaviour model.
  it("the parts of Etapa 23 carry safety notes and a behaviour model", () => {
    const parts = ["servo", "dc-motor", "relay", "buzzer-active", "buzzer-passive", "ws2812b-strip", "hc-sr04", "ldr", "keypad-4x4"];
    for (const id of parts) {
      const part = ModulePackSchema.parse(read(`components/${id}/module.json`));
      expect(part.safety?.length ?? 0, id).toBeGreaterThan(0);
      expect(part.simulation.part, id).toBeDefined();
    }
    const hc = ModulePackSchema.parse(read("components/hc-sr04/module.json"));
    expect(hc.drives).toBe(5);
    const strip = ModulePackSchema.parse(read("components/ws2812b-strip/module.json"));
    expect(strip.inputHigh?.ratio).toBe(0.7);
  });

  // Etapa 13.7: a part only claims an engine some board really runs (the Pis' python-mock since
  // Etapa 14.3).
  it("project parts claim only engines the boards run", () => {
    const engines = new Set(
      dirs("boards/").flatMap((id) => {
        const b = read(`boards/${id}/board.json`) as { simulation?: { emulator?: { engine: string } }; emulator?: { engine: string } };
        const engine = b.simulation?.emulator?.engine ?? b.emulator?.engine;
        return engine ? [engine] : [];
      }),
    );
    for (const id of dirs("components/").filter((c) => has(`components/${c}/module.json`))) {
      const part = ModulePackSchema.parse(read(`components/${id}/module.json`));
      for (const e of part.simulation.engines) expect(engines, `${id}: ${e}`).toContain(e);
    }
  });

  // A kit may list one MCU pin on two headers on purpose (the Uno's A4 and SDA are both PC4, its
  // ICSP repeats D11–D13): it says so pin by pin, and validateKit checks its positions instead.
  it("header pins are unique per board pack, except power and ground", () => {
    for (const id of dirs("boards/").filter((b) => !isKit(b))) {
      const board = BoardPackSchema.parse(read(`boards/${id}/board.json`));
      const shared = new Set([...board.pinClasses.power, ...board.pinClasses.gnd]);
      const pins = board.headers.flatMap((h) => h.pins).filter((p) => !shared.has(p));
      expect(pins.length, id).toBe(new Set(pins).size);
    }
  });
});

// Etapa 16.2: the block library (docs/bloques.md). Each block is self-contained: what it says it
// ships exists, it only leans on other blocks, and an adapted block says its author and that publishing it was authorised.
describe("the blocks in packs/blocks/", () => {
  const blocks = dirs("blocks/");
  const parse = (id: string) => BlockPackSchema.parse(read(`blocks/${id}/block.json`));

  it("there are blocks for the ESP32, the Pi and the broker", () => {
    const languages = new Set(blocks.map((id) => parse(id).language));
    expect([...languages].sort()).toEqual(["c-esp-idf", "config", "python"]);
  });

  it.each(blocks)("block %s is valid and its files exist", (id) => {
    const block = parse(id);
    expect(block.id).toBe(id);
    for (const f of [...block.files, block.example, ...(block.test.path ? [block.test.path] : [])]) {
      expect(existsSync(new URL(`blocks/${id}/${f}`, root)), f).toBe(true);
    }
    for (const b of block.boards) expect(dirs("boards/"), b).toContain(b);
    for (const s of block.sensors) expect(dirs("components/"), s).toContain(s);
    for (const b of [...block.blocks, ...(block.exampleBlocks ?? [])]) {
      expect(blocks, b).toContain(b);
      expect(b).not.toBe(id);
      // Blocks only include blocks of the same language (the C ones through ESP-IDF's REQUIRES).
      expect(parse(b).language, b).toBe(block.language === "config" ? "config" : block.language);
    }
    if (block.language === "c-esp-idf") {
      const cmake = readFileSync(new URL(`blocks/${id}/CMakeLists.txt`, root), "utf8");
      expect(cmake).toContain("idf_component_register");
      for (const b of block.blocks) expect(cmake, `REQUIRES ${b}`).toMatch(new RegExp(`REQUIRES[^)]*\\b${b}\\b`));
    }
    // Words like the old project's name stay out of ids, names and summaries (not out of the
    // provenance, which has to say where the code comes from).
    const visible = JSON.stringify([block.id, block.name, block.summary, block.teaches, block.files]);
    expect(visible).not.toMatch(/nebula/i);
  });

  it.each(blocks)("block %s states its provenance", (id) => {
    const block = parse(id);
    if (block.provenance.origin === "adapted") {
      expect(block.provenance.from).toBeTruthy();
      expect(block.provenance.author).toBeTruthy();
      expect(block.provenance.status).toBe("ok");
      // Every source file of an adapted block says so in its header.
      const thirdParty = (f: string) => (block.provenance.includes ?? []).some((i) => i.what.includes(f));
      for (const f of block.files.filter((f) => /\.(c|h|py|proto|conf)$/.test(f) && !thirdParty(f))) {
        const head = readFileSync(new URL(`blocks/${id}/${f}`, root), "utf8").slice(0, 1200);
        expect(head, f).toMatch(/Adaptado de Nebula Edge \(autor: Gabriel D[ií]az Carrasco\)/);
      }
    }
  });

  it("the block dependency graph has no cycles", () => {
    const seen = new Set<string>();
    const visit = (id: string, path: string[]) => {
      expect(path, path.join(" → ")).not.toContain(id);
      if (seen.has(id)) return;
      for (const b of parse(id).blocks) visit(b, [...path, id]);
      seen.add(id);
    };
    for (const id of blocks) visit(id, []);
  });
});

// The protocols the blocks speak (packs/protocols, docs/protocolos.md): every block, protocol and
// chip block an entry points at exists, and the IoT link options all have their entry.
describe("the protocols in packs/protocols/", () => {
  const protocols = dirs("protocols/");
  const parse = (id: string) => ProtocolPackSchema.parse(read(`protocols/${id}/protocol.json`));

  it("cover every protocol and format an IoT link can choose", () => {
    for (const id of ["mqtt", "udp", "tcp", "ble", "protobuf", "json", "csv"]) expect(protocols).toContain(id);
  });

  it.each(protocols)("protocol %s is valid and points at what exists", (id) => {
    const p = parse(id);
    expect(p.id).toBe(id);
    for (const b of p.blocks) expect(dirs("blocks/"), b).toContain(b);
    for (const r of p.related) expect(protocols, r).toContain(r);
    expect(p.related).not.toContain(id);
    if (p.chipBlock) {
      const chips = dirs("mcus/").map((m) => JSON.stringify(read(`mcus/${m}/chip.json`)));
      expect(chips.some((c) => c.includes(`"id":"${p.chipBlock}"`)), p.chipBlock).toBe(true);
    }
    expect(JSON.stringify(p)).not.toMatch(/nebula/i);
  });

  it("every block that names a network bus has a protocol that lists it", () => {
    const listed = new Set(protocols.flatMap((id) => parse(id).blocks));
    for (const b of dirs("blocks/")) {
      const block = BlockPackSchema.parse(read(`blocks/${b}/block.json`));
      if (block.buses.some((bus) => ["i2c", "spi", "wifi", "mqtt", "udp", "tcp", "ble"].includes(bus)) && block.kind !== "power")
        expect(listed, b).toContain(b);
    }
  });
});

describe("the schemas", () => {
  it("reject a pack with a typo instead of ignoring the field", () => {
    const board = read("boards/esp32-s3-devkitc1/board.json") as Record<string, unknown>;
    const result = BoardPackSchema.safeParse({ ...board, pinLable: {} });
    expect(result.success).toBe(false);
  });

  it("are published as JSON Schema, up to date (run `pnpm schema` after changing them)", () => {
    for (const [name, schema] of [
      ["block", BlockPackSchema],
      ["board", BoardPackSchema],
      ["chip", ChipContentSchema],
      ["component", ComponentPackSchema],
      ["module", ModulePackSchema],
      ["protocol", ProtocolPackSchema],
    ] as const) {
      const committed: unknown = JSON.parse(
        readFileSync(new URL(`../schema/${name}.schema.json`, import.meta.url), "utf8"),
      );
      expect(committed).toEqual(z.toJSONSchema(schema, { io: "input" }));
    }
  });
});
