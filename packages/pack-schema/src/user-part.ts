import { type ModulePack, ModulePackSchema } from "./module.ts";

// A part a teacher adds from the platform (#/parts/new, POST /api/user-parts): a module.json in a
// narrower profile than the course's packs. It wires, draws and checks like any part (projects,
// schematic, KiCad, 3D, parts list), but it is not simulated: `simulation` is always
// { model: "none", engines: [] }. The same rules run in Python (apps/api/firmlab_api/user_parts.py);
// fixtures/user-part-cases.json holds the cases both must agree on.

/** The buses a user part may use: the ones the projects' wiring engine places today. */
export const USER_PART_BUSES = ["gpio", "pwm", "adc", "i2c", "spi"] as const;

/** The fields a user part may carry (the rest of module.json is for the course's own packs). */
export const USER_PART_FIELDS = [
  "id",
  "name",
  "kind",
  "description",
  "bus",
  "signals",
  "i2c",
  "supply",
  "drives",
  "generic",
  "datasheet",
  "safety",
  "simulation",
] as const;

export const USER_PART_LIMITS = {
  bytes: 32 * 1024,
  name: 80,
  description: 400,
  note: 160,
  signals: 16,
  addresses: 8,
  volts: 24,
  safety: 6,
} as const;

export const USER_PART_ID = /^[a-z0-9][a-z0-9-]{1,47}$/;
export const SIGNAL_NAME = /^[A-Za-z0-9_+/-]{1,16}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export interface UserPartIssue {
  /** schema, field_not_allowed, too_large, id, id_taken, bus, signal_name, signal_duplicate,
   * bus_signals, i2c_missing, i2c_extra, i2c_default, i2c_duplicate, supply_range, volts,
   * datasheet_missing, datasheet_url, email, simulation, too_long, too_many */
  readonly code: string;
  readonly field: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface UserPartReport {
  readonly part: ModulePack | null;
  readonly issues: readonly UserPartIssue[];
}

const BUS_NEEDS = {
  i2c: { one: ["i2c-sda", "i2c-scl"], banned: ["spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx"] },
  spi: { one: ["spi-sck", "spi-mosi", "spi-cs"], banned: ["i2c-sda", "i2c-scl", "uart-tx", "uart-rx"] },
  gpio: { one: [], banned: ["i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx"] },
  pwm: { one: [], banned: ["i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx"] },
  adc: { one: [], banned: ["i2c-sda", "i2c-scl", "spi-mosi", "spi-miso", "spi-sck", "spi-cs", "uart-tx", "uart-rx"] },
} as const satisfies Record<(typeof USER_PART_BUSES)[number], { one: readonly string[]; banned: readonly string[] }>;

function texts(value: unknown, path: string, out: [string, string][]): void {
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => texts(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) texts(v, path ? `${path}.${k}` : k, out);
}

function idIssues(id: unknown, taken: ReadonlySet<string>): UserPartIssue[] {
  if (typeof id !== "string") return [];
  if (!USER_PART_ID.test(id)) return [{ code: "id", field: "id" }];
  return taken.has(id) ? [{ code: "id_taken", field: "id" }] : [];
}

/** Checks a user part; `taken` holds the ids of the course's parts and of the parts already added. */
export function checkUserPart(json: unknown, taken: ReadonlySet<string>): UserPartReport {
  if (JSON.stringify(json ?? null).length > USER_PART_LIMITS.bytes) return { part: null, issues: [{ code: "too_large", field: "" }] };
  if (!json || typeof json !== "object" || Array.isArray(json)) return { part: null, issues: [{ code: "schema", field: "" }] };
  // A key of the course's packs (nivel, power, load…) is "not allowed" here; any other unknown key, or
  // a field of the wrong shape, is a schema error.
  const known = Object.keys(ModulePackSchema.shape);
  const keys = Object.keys(json);
  if (keys.some((k) => !known.includes(k))) return { part: null, issues: [{ code: "schema", field: keys.find((k) => !known.includes(k)) ?? "" }] };
  const extra = keys.filter((k) => !(USER_PART_FIELDS as readonly string[]).includes(k));
  const own = Object.fromEntries(Object.entries(json).filter(([k]) => !extra.includes(k)));
  const parsed = ModulePackSchema.safeParse(own);
  if (!parsed.success) {
    // Every field with a problem (a form shows each one), and the id's own checks when it is a string.
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
    const issues: UserPartIssue[] = fields.map((field) => ({ code: "schema", field }));
    issues.push(...idIssues((json as { id?: unknown }).id, taken));
    return { part: null, issues };
  }
  const part = parsed.data;
  const issues: UserPartIssue[] = extra.map((field) => ({ code: "field_not_allowed", field }));
  const L = USER_PART_LIMITS;

  issues.push(...idIssues(part.id, taken));
  if (part.name.length > L.name) issues.push({ code: "too_long", field: "name", params: { max: L.name } });
  if (part.description.length > L.description) issues.push({ code: "too_long", field: "description", params: { max: L.description } });

  const bus = (USER_PART_BUSES as readonly string[]).includes(part.bus) ? (part.bus as (typeof USER_PART_BUSES)[number]) : null;
  if (!bus) issues.push({ code: "bus", field: "bus" });

  if (part.signals.length > L.signals) issues.push({ code: "too_many", field: "signals", params: { max: L.signals } });
  const seen = new Set<string>();
  part.signals.forEach((s, i) => {
    if (!SIGNAL_NAME.test(s.name)) issues.push({ code: "signal_name", field: `signals[${i}].name` });
    const key = s.name.toUpperCase();
    if (seen.has(key)) issues.push({ code: "signal_duplicate", field: `signals[${i}].name`, params: { name: s.name } });
    seen.add(key);
    if (s.note && s.note.length > L.note) issues.push({ code: "too_long", field: `signals[${i}].note`, params: { max: L.note } });
  });
  if (bus) {
    const rule = BUS_NEEDS[bus];
    for (const need of rule.one) {
      const n = part.signals.filter((s) => s.needs === need).length;
      if (n !== 1) issues.push({ code: "bus_signals", field: "signals", params: { need, count: n } });
    }
    for (const s of part.signals)
      if ((rule.banned as readonly string[]).includes(s.needs)) issues.push({ code: "bus_signals", field: "signals", params: { need: s.needs, count: -1 } });
    if (bus === "adc" && !part.signals.some((s) => s.needs === "adc")) issues.push({ code: "bus_signals", field: "signals", params: { need: "adc", count: 0 } });
  }

  if (part.bus === "i2c" && !part.i2c) issues.push({ code: "i2c_missing", field: "i2c" });
  if (part.bus !== "i2c" && part.i2c) issues.push({ code: "i2c_extra", field: "i2c" });
  if (part.i2c) {
    if (part.i2c.addresses.length > L.addresses) issues.push({ code: "too_many", field: "i2c.addresses", params: { max: L.addresses } });
    if (new Set(part.i2c.addresses).size !== part.i2c.addresses.length) issues.push({ code: "i2c_duplicate", field: "i2c.addresses" });
    if (!part.i2c.addresses.includes(part.i2c.default)) issues.push({ code: "i2c_default", field: "i2c.default" });
  }

  if (part.supply) {
    if (part.supply.min > part.supply.max) issues.push({ code: "supply_range", field: "supply" });
    if (part.supply.max > L.volts) issues.push({ code: "volts", field: "supply.max", params: { max: L.volts } });
  }
  if (part.drives !== undefined && part.drives > L.volts) issues.push({ code: "volts", field: "drives", params: { max: L.volts } });

  if (!part.generic && !part.datasheet) issues.push({ code: "datasheet_missing", field: "datasheet" });
  if (part.datasheet && !/^https?:\/\//i.test(part.datasheet.url)) issues.push({ code: "datasheet_url", field: "datasheet.url" });
  if (part.safety && part.safety.length > L.safety) issues.push({ code: "too_many", field: "safety", params: { max: L.safety } });

  if (part.simulation.model !== "none" || part.simulation.engines.length > 0 || part.simulation.part !== undefined)
    issues.push({ code: "simulation", field: "simulation" });

  const all: [string, string][] = [];
  texts(own, "", all);
  for (const [field, value] of all) if (EMAIL.test(value) && field !== "datasheet.url") issues.push({ code: "email", field });

  return { part: issues.length === 0 ? part : null, issues };
}
