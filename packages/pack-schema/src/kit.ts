import * as z from "zod/mini";
import type { BoardPack } from "./board.ts";
import type { McuPack } from "./mcu.ts";
import { MODEL_FRAMES } from "./constants.ts";

/**
 * The board kit: what a teacher or student provides to add a board without touching code
 * (docs/board-kit.md). A kit is a folder or a ZIP with:
 *
 *   board.json   this schema (identity, headers, on-board hardware, files, firmware, emulator)
 *   pins.csv     one row per physical pin of every header (parsePinsCsv)
 *   images/…     the top view (required) and other files board.json names
 *
 * validateKit() checks all of it and says, for each problem, which step of the wizard it belongs
 * to, which field or CSV row, and what is expected. kitToBoard() turns a valid kit into the same
 * Board the packs in packs/boards produce, so the gallery, pinout and 3D model need nothing else.
 * apps/api repeats the checks in Python (fixtures/kit-cases.json keeps both in step).
 */

export const KIT_LIMITS = {
  /** The top-view picture, raster formats: at least this long on its long side. */
  minImagePx: 1200,
  imageBytes: 10 * 1024 * 1024,
  modelBytes: 20 * 1024 * 1024,
  documentBytes: 20 * 1024 * 1024,
  /** The whole kit, unpacked. */
  kitBytes: 64 * 1024 * 1024,
  files: 40,
  pins: 400,
} as const;

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "svg"] as const;
export const MODEL_EXTENSIONS = ["glb", "step", "stp", "wrl"] as const;
export const DOCUMENT_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "svg", "txt", "md"] as const;

/** Ids a kit cannot take: they are routes (#/boards/new). */
export const RESERVED_IDS = ["new", "template", "_template"] as const;

const Text = z.string().check(z.trim(), z.minLength(1));
const FileRef = z.strictObject({
  /** Path inside the kit ("images/top.png"): letters, digits, - _ . and /, no "..". */
  file: z.string().check(z.regex(/^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*$/)),
  license: Text,
});
const Mm = z.number().check(z.positive());
const PinName = z.string().check(z.regex(/^[A-Z][A-Z0-9_]*$/));

export const KitHeaderSchema = z.strictObject({
  /** The connector's id on the silkscreen ("J1", "CN7"); pins.csv names it in its first column. */
  id: z.string().check(z.regex(/^[A-Za-z0-9_-]+$/)),
  rows: z.union([z.literal(1), z.literal(2)]),
  pitch_mm: Mm,
  side: z.enum(["left", "right", "top", "bottom"]),
  /** Pin 1's position on the PCB, in mm from the board's top-left corner. */
  position: z.strictObject({ x: z.number(), y: z.number() }),
});

const Active = z.enum(["high", "low"]);
export const OnboardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("led"),
    label: z.optional(z.string()),
    pin: PinName,
    active: Active,
    color: z.optional(z.string()),
    /** An addressable LED ("ws2812"): one pin, many colours. */
    protocol: z.optional(z.string()),
  }),
  z.strictObject({
    kind: z.literal("button"),
    label: z.optional(z.string()),
    pin: PinName,
    pull: z.enum(["up", "down", "none"]),
    active: Active,
  }),
  z.strictObject({
    kind: z.literal("console"),
    /** The UART the firmware prints on ("UART0", "LPUART1"). */
    peripheral: z.string().check(z.regex(/^[A-Z][A-Z0-9_]*$/)),
    tx: PinName,
    rx: PinName,
    /** How it reaches the computer: a USB-UART bridge chip, or the MCU's own USB. */
    via: z.enum(["usb-uart", "native-usb", "header"]),
  }),
  z.strictObject({ kind: z.literal("crystal"), frequency_hz: z.number().check(z.positive()), pins: z.optional(z.array(PinName)) }),
  z.strictObject({
    kind: z.literal("sensor"),
    name: Text,
    bus: z.enum(["i2c", "spi", "uart", "analog", "gpio"]),
    pins: z.array(PinName).check(z.minLength(1)),
    /** I²C address, as written in its datasheet ("0x68"). */
    address: z.optional(z.string()),
  }),
]);

export const ToolchainSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("pio-arduino"), board: Text }),
  z.strictObject({ kind: z.literal("esp-idf"), target: Text }),
  z.strictObject({
    kind: z.literal("stm32-hal"),
    linker: z.optional(z.string()),
    flash_kb: z.optional(z.number().check(z.positive())),
    ram_kb: z.optional(z.number().check(z.positive())),
  }),
]);

const Support = z.enum(["ok", "partial", "blocks", "missing"]);

export const BoardKitSchema = z.strictObject({
  $schema: z.optional(z.string()),
  /** The kit format's version. */
  kit: z.literal(1),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]{1,47}$/)),
  name: Text,
  vendor: Text,
  revision: Text,
  type: z.enum(["devboard", "custom"]),
  /** An MCU pack in packs/mcus ("esp32s3", "stm32g474"). */
  mcu: Text,
  description: Text,
  dimensions: z.strictObject({ width: Mm, height: Mm }),
  /** The licence of the kit's own files (its picture, model and pin list): "CC-BY-4.0", "MIT"… */
  license: Text,
  /** Names only, never e-mail addresses. */
  authors: z.optional(z.array(z.string().check(z.regex(/^[^@]+$/)))),
  headers: z.array(KitHeaderSchema).check(z.minLength(1)),
  onboard: z._default(z.array(OnboardSchema), []),
  images: z.strictObject({ top: FileRef, bottom: z.optional(FileRef) }),
  model: z.optional(
    z.strictObject({
      ...FileRef.shape,
      /**
       * How the model sits: "board" when it is drawn in the anchors' frame (mm, origin at the PCB's
       * centre, its top face at y = 0, x along the board), so callouts land exactly; "fit" (the
       * default) when it is not, and the viewer centres it and scales it to `dimensions`.
       */
      frame: z.optional(z.enum(MODEL_FRAMES)),
      /** Etapa 20.7: a light version of the model (a GLB in the kit), for the basic 3D quality. */
      lite: z.optional(FileRef.shape.file),
      /**
       * Etapa 25: the model's licence notice (a text file in the kit), when the model carries a
       * licence of its own: the Uno's, derived from Arduino's CC BY-SA design files.
       */
      notice: z.optional(FileRef.shape.file),
    }),
  ),
  /** Where callouts point on the 3D model, in mm (x along the board from its centre, y up, z across). */
  anchors: z.optional(
    z.array(z.strictObject({ part: Text, label: Text, at: z.tuple([z.number(), z.number(), z.number()]) })),
  ),
  documents: z._default(
    z.array(
      z.strictObject({
        title: Text,
        kind: z.enum(["datasheet", "schematic", "manual", "other"]),
        url: z.optional(z.url()),
        file: z.optional(z.string().check(z.regex(/^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]*$/))),
        license: Text,
        /** A file is kept only if its licence allows sharing it; otherwise the kit links to it. */
        redistributable: z._default(z.boolean(), false),
      }),
    ),
    [],
  ),
  toolchains: z._default(z.array(ToolchainSchema), []),
  emulator: z.optional(
    z.strictObject({
      /** An emulator package (packs/emulators): "qemu-esp32s3", "renode-stm32g474". */
      engine: Text,
      /** For Renode: the platform file (.repl) of the board, if it is not the MCU's. */
      machine: z.optional(z.string()),
      /** The console UART, as onboard[] names it. */
      console: Text,
      /** What was actually tried: only "ok" counts, the same rule as the packs. */
      peripherals: z.record(z.string(), Support),
    }),
  ),
});

export type BoardKit = z.infer<typeof BoardKitSchema>;
export type KitHeader = z.infer<typeof KitHeaderSchema>;
export type Onboard = z.infer<typeof OnboardSchema>;

// ---------------------------------------------------------------- pins.csv

export const PIN_TYPES = ["io", "power", "gnd", "nc", "reset", "boot"] as const;
export type PinType = (typeof PIN_TYPES)[number];

export const PIN_COLUMNS = ["header", "position", "row", "col", "label", "mcu_pin", "type", "voltage", "notes"] as const;
const REQUIRED_COLUMNS = ["header", "position", "label", "mcu_pin", "type"] as const;

export interface KitPin {
  readonly header: string;
  readonly position: number;
  readonly row?: number;
  readonly col?: number;
  readonly label: string;
  readonly mcuPin?: string;
  readonly type: PinType;
  readonly voltage?: number;
  readonly notes?: string;
  /** The line in pins.csv (the header line is 1). */
  readonly line: number;
}

/**
 * One cell per field, RFC 4180: separators and quotes inside "…", "" for a quote. The separator is
 * "," or, when the first line has only semicolons (spreadsheets in some locales), ";".
 */
export function splitCsv(text: string): string[][] {
  const first = text.split("\n", 1)[0] ?? "";
  const sep = first.includes(";") && !first.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---------------------------------------------------------------- issues

/** The wizard step a problem belongs to. */
export type KitStep = "basics" | "pins" | "onboard" | "visuals" | "documents" | "firmware";

export interface KitIssue {
  readonly step: KitStep;
  /** A stable code: the wizard translates it (kit.issues.<code>), the API returns it. */
  readonly code: string;
  /** The field ("headers.0.pitch_mm", "images.top") or, for pins.csv, the column. */
  readonly field: string;
  /** The line of pins.csv, when the problem is in one. */
  readonly line?: number;
  /** Values for the message: the pin, the header, the limit… */
  readonly params?: Readonly<Record<string, string | number>>;
  /** The message in English, for logs, the API and docs. */
  readonly message: string;
}

const STEP_OF_FIELD: readonly (readonly [RegExp, KitStep])[] = [
  [/^(headers|pins)/, "pins"],
  [/^onboard/, "onboard"],
  [/^(images|model|anchors|dimensions)/, "visuals"],
  [/^documents/, "documents"],
  [/^(toolchains|emulator)/, "firmware"],
];
const stepOf = (field: string): KitStep => STEP_OF_FIELD.find(([re]) => re.test(field))?.[1] ?? "basics";

/** What the kit says about a file it names, measured by whoever has the bytes (browser or API). */
export interface KitFile {
  readonly size: number;
  /** Raster images only. */
  readonly width?: number;
  readonly height?: number;
}

export interface KitInput {
  readonly board: unknown;
  readonly pinsCsv: string;
  /** Every file of the kit except board.json and pins.csv, by its path in the kit. */
  readonly files: Readonly<Record<string, KitFile>>;
  /** The MCU packs the platform has. */
  readonly mcus: ReadonlyMap<string, McuPack>;
  /** Board ids already taken (the packs, and other kits when adding a new one). */
  readonly takenIds?: ReadonlySet<string>;
}

export type KitLevel = "catalog" | "simulated" | "emulated";

export interface KitReport {
  readonly issues: readonly KitIssue[];
  /** Present when board.json itself parsed. */
  readonly kit?: BoardKit;
  readonly pins: readonly KitPin[];
  /** The level the kit reaches; null while it has problems. */
  readonly level: KitLevel | null;
  /** What is missing for the next level, as codes (kit.next.<code>). */
  readonly next: readonly string[];
}

const ext = (path: string) => path.toLowerCase().split(".").pop() ?? "";

// ---------------------------------------------------------------- validation

export function validateKit(input: KitInput): KitReport {
  const issues: KitIssue[] = [];
  const add = (issue: Omit<KitIssue, "step"> & { step?: KitStep }) =>
    issues.push({ step: issue.step ?? stepOf(issue.field), ...issue });

  const parsed = BoardKitSchema.safeParse(input.board);
  const kit = parsed.success ? parsed.data : undefined;
  if (!parsed.success)
    for (const e of parsed.error.issues) {
      const field = e.path.join(".") || "board.json";
      add({ code: "schema", field, params: { detail: e.message }, message: `${field}: ${e.message}` });
    }

  const mcu = kit ? input.mcus.get(kit.mcu) : undefined;
  if (kit) {
    if ((RESERVED_IDS as readonly string[]).includes(kit.id) || input.takenIds?.has(kit.id))
      add({ code: "id-taken", field: "id", params: { id: kit.id }, message: `The id "${kit.id}" is already taken` });
    if (!mcu)
      add({
        code: "unknown-mcu",
        field: "mcu",
        params: { mcu: kit.mcu, known: [...input.mcus.keys()].join(", ") },
        message: `No MCU pack "${kit.mcu}"; known: ${[...input.mcus.keys()].join(", ")}`,
      });
    const ids = kit.headers.map((h) => h.id);
    for (const [i, id] of ids.entries())
      if (ids.indexOf(id) !== i)
        add({ code: "duplicate-header", field: `headers.${i}.id`, params: { header: id }, message: `Header ${id} is declared twice` });
  }

  const pins = checkPins(input.pinsCsv, kit, mcu, add);
  if (kit) {
    checkOnboard(kit, mcu, add);
    checkFiles(kit, input.files, add);
    checkFirmware(kit, mcu, add);
  }

  const { level, next } = kit && !issues.length ? levelOf(kit, mcu) : { level: null, next: [] };
  return { issues, ...(kit ? { kit } : {}), pins, level, next };
}

/**
 * A kit the API already checked, read back: board.json and its pin list, or null if either does
 * not parse (an old or damaged kit is left out of the gallery, never half drawn).
 */
export function readKit(board: unknown, pinsCsv: string): { kit: BoardKit; pins: KitPin[] } | null {
  const parsed = BoardKitSchema.safeParse(board);
  if (!parsed.success) return null;
  let broken = false;
  const pins = checkPins(pinsCsv, parsed.data, undefined, () => {
    broken = true;
  });
  return broken ? null : { kit: parsed.data, pins };
}

type Add = (issue: Omit<KitIssue, "step"> & { step?: KitStep }) => void;

function checkPins(csv: string, kit: BoardKit | undefined, mcu: McuPack | undefined, add: Add): KitPin[] {
  const rows = splitCsv(csv);
  const head = (rows[0] ?? []).map((c) => c.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !head.includes(c));
  if (!rows.length || missing.length) {
    add({
      code: "csv-columns",
      field: "pins",
      line: 1,
      params: { columns: missing.join(", ") || REQUIRED_COLUMNS.join(", ") },
      message: `pins.csv needs the columns ${REQUIRED_COLUMNS.join(", ")}; missing: ${missing.join(", ")}`,
    });
    return [];
  }
  if (rows.length - 1 > KIT_LIMITS.pins)
    add({ code: "csv-too-long", field: "pins", params: { max: KIT_LIMITS.pins }, message: `pins.csv has more than ${KIT_LIMITS.pins} pins` });

  const col = (row: string[], name: string) => {
    const i = head.indexOf(name);
    return i < 0 ? "" : (row[i] ?? "").trim();
  };
  const known = new Set(mcu?.pins.map((p) => p.name));
  const headers = new Map(kit?.headers.map((h) => [h.id, h]));
  const pins: KitPin[] = [];
  const seen = new Map<string, number>();
  for (const [i, row] of rows.slice(1).entries()) {
    const line = i + 2;
    const header = col(row, "header");
    const positionText = col(row, "position");
    const position = Number(positionText);
    const type = col(row, "type").toLowerCase();
    const mcuPin = col(row, "mcu_pin").toUpperCase();
    const label = col(row, "label");
    const bad = (code: string, field: string, message: string, params: Record<string, string | number> = {}) =>
      add({ code, field, line, step: "pins", params: { line, ...params }, message: `pins.csv line ${line}: ${message}` });

    if (kit && !headers.has(header))
      bad("pin-unknown-header", "header", `header "${header}" is not declared in board.json`, { header });
    if (!Number.isInteger(position) || position < 1)
      bad("pin-position", "position", `position must be a whole number from 1, not "${positionText}"`, { value: positionText });
    if (!label) bad("pin-label", "label", "the label is empty");
    if (!(PIN_TYPES as readonly string[]).includes(type))
      bad("pin-type", "type", `type "${type}" is not one of ${PIN_TYPES.join(", ")}`, { value: type });
    if (type === "io" && !mcuPin) bad("pin-io-unmapped", "mcu_pin", "an io pin needs its MCU pin (mcu_pin)");
    if (mcuPin && mcu && !known.has(mcuPin))
      bad("pin-unknown-mcu-pin", "mcu_pin", `${mcuPin} is not a pin of the ${mcu.name}`, { pin: mcuPin, mcu: mcu.name });
    const key = `${header}#${position}`;
    if (seen.has(key))
      bad("pin-duplicate", "position", `${header} pin ${position} is already on line ${seen.get(key)}`, {
        header,
        position,
        other: seen.get(key) ?? 0,
      });
    else seen.set(key, line);
    const voltageText = col(row, "voltage");
    const voltage = voltageText ? Number(voltageText.replace(",", ".")) : undefined;
    if (voltageText && !Number.isFinite(voltage))
      bad("pin-voltage", "voltage", `voltage "${voltageText}" is not a number`, { value: voltageText });
    const rowN = Number(col(row, "row")) || undefined;
    const colN = Number(col(row, "col")) || undefined;
    const notes = col(row, "notes") || undefined;
    pins.push({
      header,
      position,
      label,
      type: (PIN_TYPES as readonly string[]).includes(type) ? (type as PinType) : "nc",
      line,
      ...(mcuPin ? { mcuPin } : {}),
      ...(rowN ? { row: rowN } : {}),
      ...(colN ? { col: colN } : {}),
      ...(voltage !== undefined && Number.isFinite(voltage) ? { voltage } : {}),
      ...(notes ? { notes } : {}),
    });
  }
  // Every declared header has rows, starting at pin 1.
  for (const [i, h] of (kit?.headers ?? []).entries()) {
    const own = pins.filter((p) => p.header === h.id);
    if (!own.length)
      add({ code: "header-empty", field: `headers.${i}`, step: "pins", params: { header: h.id }, message: `Header ${h.id} has no pins in pins.csv` });
    else if (!own.some((p) => p.position === 1))
      add({ code: "header-no-pin-1", field: `headers.${i}`, step: "pins", params: { header: h.id }, message: `Header ${h.id} has no pin 1` });
  }
  return pins;
}

function checkOnboard(kit: BoardKit, mcu: McuPack | undefined, add: Add) {
  const known = new Set(mcu?.pins.map((p) => p.name));
  const check = (pin: string, field: string) => {
    if (mcu && !known.has(pin))
      add({ code: "onboard-unknown-pin", field, params: { pin, mcu: mcu.name }, message: `${field}: ${pin} is not a pin of the ${mcu.name}` });
  };
  for (const [i, item] of kit.onboard.entries()) {
    const at = `onboard.${i}`;
    if (item.kind === "led" || item.kind === "button") check(item.pin, `${at}.pin`);
    if (item.kind === "console") {
      check(item.tx, `${at}.tx`);
      check(item.rx, `${at}.rx`);
      if (mcu && !mcu.peripherals.some((p) => p.instance === item.peripheral))
        add({
          code: "onboard-unknown-peripheral",
          field: `${at}.peripheral`,
          params: { peripheral: item.peripheral, mcu: mcu.name },
          message: `${at}.peripheral: the ${mcu.name} has no ${item.peripheral}`,
        });
    }
    if (item.kind === "sensor" || item.kind === "crystal")
      for (const [j, pin] of (item.pins ?? []).entries()) check(pin, `${at}.pins.${j}`);
  }
}

function checkFiles(kit: BoardKit, files: Readonly<Record<string, KitFile>>, add: Add) {
  const need = (path: string, field: string, allowed: readonly string[], maxBytes: number) => {
    const file = files[path];
    if (!(allowed as readonly string[]).includes(ext(path))) {
      add({ code: "file-type", field, params: { file: path, allowed: allowed.join(", ") }, message: `${field}: ${path} must be ${allowed.join(", ")}` });
      return undefined;
    }
    if (!file) {
      add({ code: "file-missing", field, params: { file: path }, message: `${field}: the kit has no file ${path}` });
      return undefined;
    }
    if (file.size > maxBytes)
      add({
        code: "file-too-large",
        field,
        params: { file: path, max: Math.round(maxBytes / 1024 / 1024) },
        message: `${field}: ${path} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
      });
    return file;
  };
  for (const [key, ref] of Object.entries(kit.images)) {
    if (!ref) continue;
    const file = need(ref.file, `images.${key}`, IMAGE_EXTENSIONS, KIT_LIMITS.imageBytes);
    if (file && ext(ref.file) !== "svg") {
      const long = Math.max(file.width ?? 0, file.height ?? 0);
      if (long < KIT_LIMITS.minImagePx)
        add({
          code: "image-too-small",
          field: `images.${key}`,
          params: { file: ref.file, px: long, min: KIT_LIMITS.minImagePx },
          message: `images.${key}: ${ref.file} is ${long} px on its long side; at least ${KIT_LIMITS.minImagePx} px`,
        });
    }
  }
  if (kit.model) need(kit.model.file, "model", MODEL_EXTENSIONS, KIT_LIMITS.modelBytes);
  if (kit.model?.lite) need(kit.model.lite, "model", ["glb"], KIT_LIMITS.modelBytes);
  for (const [i, doc] of kit.documents.entries()) {
    const field = `documents.${i}`;
    if (!doc.url && !doc.file)
      add({ code: "document-empty", field, params: { title: doc.title }, message: `${field}: give a URL or a file` });
    if (doc.file && !doc.redistributable)
      add({
        code: "document-not-shareable",
        field,
        params: { title: doc.title },
        message: `${field}: a file is kept only when its licence allows sharing it (redistributable: true); otherwise give its URL`,
      });
    if (doc.file) need(doc.file, field, DOCUMENT_EXTENSIONS, KIT_LIMITS.documentBytes);
  }
  const named = new Set(
    [
      kit.images.top.file,
      kit.images.bottom?.file,
      kit.model?.file,
      kit.model?.lite,
      kit.model?.notice,
      ...kit.documents.map((d) => d.file),
    ].filter((f): f is string => Boolean(f)),
  );
  for (const path of Object.keys(files))
    if (!named.has(path))
      add({ code: "file-unused", field: "files", step: "visuals", params: { file: path }, message: `${path} is in the kit but board.json does not name it` });
  const total = Object.values(files).reduce((n, f) => n + f.size, 0);
  if (Object.keys(files).length > KIT_LIMITS.files || total > KIT_LIMITS.kitBytes)
    add({ code: "kit-too-large", field: "files", step: "visuals", params: { max: KIT_LIMITS.kitBytes / 1024 / 1024 }, message: "The kit has too many or too large files" });
}

function checkFirmware(kit: BoardKit, mcu: McuPack | undefined, add: Add) {
  const emu = kit.emulator;
  if (!emu) return;
  if (mcu && mcu.emulator?.engine !== emu.engine)
    add({
      code: "emulator-unsupported",
      field: "emulator.engine",
      params: { engine: emu.engine, mcu: mcu.name, supported: mcu.emulator?.engine ?? "-" },
      message: `emulator.engine: the ${mcu.name} runs in ${mcu.emulator?.engine ?? "no emulator"}, not ${emu.engine}`,
    });
  const consoles = kit.onboard.filter((o) => o.kind === "console").map((o) => o.peripheral);
  if (!consoles.includes(emu.console))
    add({
      code: "emulator-console",
      field: "emulator.console",
      params: { console: emu.console },
      message: `emulator.console: ${emu.console} is not a console in onboard[]`,
    });
}

/** The level a valid kit reaches, and what the next one needs. */
export function levelOf(kit: BoardKit, mcu: McuPack | undefined): { level: KitLevel; next: string[] } {
  const has = (kind: Onboard["kind"]) => kit.onboard.some((o) => o.kind === kind);
  const simulatedNeeds = [
    ...(has("console") ? [] : ["console"]),
    ...(has("led") || has("button") ? [] : ["led-or-button"]),
  ];
  if (simulatedNeeds.length) return { level: "catalog", next: simulatedNeeds };
  const emulatedNeeds = [
    ...(mcu?.emulator ? [] : ["mcu-emulator"]),
    ...(kit.emulator ? [] : ["emulator"]),
    ...(kit.emulator && Object.values(kit.emulator.peripherals).includes("ok") ? [] : ["emulator-tested"]),
    ...(kit.toolchains.length ? [] : ["toolchain"]),
  ];
  if (emulatedNeeds.length) return { level: "simulated", next: emulatedNeeds };
  return { level: "emulated", next: [] };
}

// ---------------------------------------------------------------- kit → board

const SIDE = { left: "L", top: "L", right: "R", bottom: "R" } as const;

/** The kit's logic level: the one voltage all its io pins share in pins.csv, if they agree. */
function logicOf(pins: readonly KitPin[]): { logicVolts?: number } {
  const volts = new Set(pins.filter((p) => p.type === "io" && p.voltage !== undefined).map((p) => p.voltage));
  const [only] = volts;
  return volts.size === 1 && only !== undefined ? { logicVolts: only } : {};
}

/**
 * The Board the platform draws for a valid kit. `url` turns a path inside the kit into the URL
 * its file is served at. A kit board has no lessons of its own (tracks: []) yet.
 */
export function kitToBoard(
  kit: BoardKit,
  pins: readonly KitPin[],
  mcu: McuPack,
  level: KitLevel,
  url: (path: string) => string,
): BoardPack {
  const nameOf = (p: KitPin) => p.mcuPin ?? p.label;
  const headers = kit.headers.map((h) => ({
    id: h.id,
    side: SIDE[h.side],
    pins: pins
      .filter((p) => p.header === h.id)
      .sort((a, b) => a.position - b.position)
      .map(nameOf),
  }));
  const pinLabels: Record<string, string> = {};
  for (const p of pins) if (p.mcuPin && p.label !== p.mcuPin) pinLabels[p.mcuPin] = p.label;
  // A pin on two headers (the Uno's PB5 is D13 and ICSP's SCK): code names it after the first one
  // in pins.csv (D13 → Arduino pin 13).
  const codeNames: Record<string, string> = {};
  for (const p of pins) if (p.mcuPin && p.label !== p.mcuPin && !(p.mcuPin in codeNames)) codeNames[p.mcuPin] = p.label;
  const cautious = new Set(mcu.pins.filter((p) => p.caution).map((p) => p.name));
  const names = (types: readonly PinType[]) => [
    ...new Set(pins.filter((p) => types.includes(p.type)).map(nameOf)),
  ];
  const avoid = [
    ...new Set([...names(["reset", "boot"]), ...pins.filter((p) => p.mcuPin && cautious.has(p.mcuPin)).map(nameOf)]),
  ];
  const emulator =
    level === "emulated" && kit.emulator
      ? { engine: kit.emulator.engine, peripherals: kit.emulator.peripherals }
      : undefined;
  return {
    id: kit.id,
    name: kit.name,
    vendor: kit.vendor,
    display: { short: kit.name, variant: `${mcu.name} · rev ${kit.revision}`, family: mcu.family },
    type: kit.type,
    dimensions: kit.dimensions,
    image: { src: url(kit.images.top.file), license: kit.images.top.license },
    tracks: [],
    mcu: kit.mcu,
    headers,
    pinLabels,
    codeNames,
    pinClasses: { power: names(["power"]), gnd: names(["gnd"]), avoid },
    parts: [],
    ...logicOf(pins),
    model3d: kit.model
      ? {
          src: url(kit.model.file.replace(/\.(step|stp|wrl)$/i, ".glb")),
          ...(kit.model.frame ? { frame: kit.model.frame } : {}),
          ...(kit.model.lite ? { lite: url(kit.model.lite) } : {}),
        }
      : { procedural: "generic-board" },
    datasheets: kit.documents.flatMap((d) => {
      const href = d.file && d.redistributable ? url(d.file) : d.url;
      return href ? [{ title: d.title, url: href, license: d.license }] : [];
    }),
    simulation: { behavioral: level !== "catalog", ...(emulator ? { emulator } : {}) },
    toolchains: kit.toolchains.map((t) => t.kind),
  };
}
