// Step 4 of the part search: a footprint's numbers against the datasheet's, and a symbol's pins
// against a pin table (PCB handbook, chapter 3: pin numbering, pad 1, pitch, courtyard, paste).
// What can be measured is checked here; the rest stays a checklist for the reader.

export interface FootprintFacts {
  readonly padCount: number;
  readonly pitch: number | null;
  readonly smd: boolean;
  readonly pad1: object | null;
  readonly courtyard: { readonly w: number; readonly h: number } | null;
  readonly fab: { readonly w: number; readonly h: number } | null;
  readonly pads: readonly { readonly number: string; readonly paste: boolean; readonly mask: boolean; readonly tht: boolean }[];
}

export interface Expected {
  readonly pins: number;
  readonly pitch?: number;
  readonly body?: { readonly w: number; readonly h: number };
}

export interface AuditRow {
  readonly id: "pads" | "pitch" | "body" | "pad1" | "courtyard" | "paste";
  readonly expected: string;
  readonly actual: string;
  readonly ok: boolean;
}

const mm = (v: number) => `${Number(v.toFixed(3))} mm`;
const TOL = 0.05;

/** Rows to show; a row is only there when the datasheet fact behind it is known. */
export function auditFootprint(fp: FootprintFacts, want: Expected): AuditRow[] {
  const rows: AuditRow[] = [{ id: "pads", expected: String(want.pins), actual: String(fp.padCount), ok: fp.padCount === want.pins }];
  if (want.pitch !== undefined) {
    rows.push({
      id: "pitch",
      expected: mm(want.pitch),
      actual: fp.pitch === null ? "—" : mm(fp.pitch),
      ok: fp.pitch !== null && Math.abs(fp.pitch - want.pitch) <= TOL,
    });
  }
  if (want.body && fp.fab) {
    const a = Math.min(want.body.w, want.body.h);
    const b = Math.max(want.body.w, want.body.h);
    const c = Math.min(fp.fab.w, fp.fab.h);
    const d = Math.max(fp.fab.w, fp.fab.h);
    rows.push({
      id: "body",
      expected: `${a} × ${b} mm`,
      actual: `${Number(c.toFixed(2))} × ${Number(d.toFixed(2))} mm`,
      ok: Math.abs(a - c) <= 0.1 && Math.abs(b - d) <= 0.1,
    });
  }
  rows.push({ id: "pad1", expected: "1", actual: fp.pad1 ? "1" : "—", ok: fp.pad1 !== null });
  rows.push({
    id: "courtyard",
    expected: "F.CrtYd",
    actual: fp.courtyard ? `${mm(fp.courtyard.w)} × ${mm(fp.courtyard.h)}` : "—",
    ok: fp.courtyard !== null,
  });
  if (fp.smd) {
    const missing = fp.pads.filter((p) => p.number && (!p.paste || !p.mask)).length;
    rows.push({ id: "paste", expected: "F.Paste + F.Mask", actual: missing ? `${missing} ✗` : "✓", ok: missing === 0 });
  }
  return rows;
}

export interface PinRow {
  readonly number: string;
  readonly want: string | undefined;
  readonly have: string | undefined;
  readonly same: boolean;
}

/** A symbol's pins against a pin table, by pin number (names compared case-insensitively). */
export function comparePins(table: readonly { number: number | string; name: string }[], symbol: readonly { number: string; name: string }[]): PinRow[] {
  const numbers = [...new Set([...table.map((p) => String(p.number)), ...symbol.map((p) => p.number)])];
  numbers.sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  return numbers.map((n) => {
    const want = table.find((p) => String(p.number) === n)?.name;
    const have = symbol.find((p) => p.number === n)?.name;
    return { number: n, want, have, same: want !== undefined && have !== undefined && want.toLowerCase() === have.toLowerCase() };
  });
}
