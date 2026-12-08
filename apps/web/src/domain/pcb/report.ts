// KiCad's ERC/DRC JSON reports (kicad-cli --format json), in the shape the API returns
// (apps/api/firmlab_api/kicad_check.py does the same): one list of violations per check,
// with their group, severity and the items they name. Also: which handbook section explains each
// kind of violation, for the ones a first board meets most.

export type ViolationGroup = "erc" | "drc" | "unconnected" | "parity";

export interface ReportViolation {
  readonly group: ViolationGroup;
  readonly severity: string;
  readonly type: string;
  readonly description: string;
  readonly items: readonly { readonly description: string }[];
}

export type CheckResult =
  | { readonly ran: false }
  | {
      readonly ran: true;
      readonly errors: number;
      readonly warnings: number;
      readonly violations: readonly ReportViolation[];
      readonly parity?: boolean;
    };

interface KicadViolation {
  readonly severity?: string;
  readonly type?: string;
  readonly description?: string;
  readonly items?: readonly { readonly description?: string }[];
}

const violation = (v: KicadViolation, group: ViolationGroup): ReportViolation => ({
  group,
  severity: v.severity ?? "error",
  type: v.type ?? "",
  description: v.description ?? "",
  items: (v.items ?? []).map((i) => ({ description: i.description ?? "" })),
});

const summary = (violations: ReportViolation[]): CheckResult => ({
  ran: true,
  errors: violations.filter((v) => v.severity === "error").length,
  warnings: violations.filter((v) => v.severity === "warning").length,
  violations,
});

export function ercResult(report: { readonly sheets?: readonly { readonly violations?: readonly KicadViolation[] }[] }): CheckResult {
  return summary((report.sheets ?? []).flatMap((s) => (s.violations ?? []).map((v) => violation(v, "erc"))));
}

export function drcResult(report: {
  readonly violations?: readonly KicadViolation[];
  readonly unconnected_items?: readonly KicadViolation[];
  readonly schematic_parity?: readonly KicadViolation[];
}): CheckResult {
  return {
    ...(summary([
      ...(report.violations ?? []).map((v) => violation(v, "drc")),
      ...(report.unconnected_items ?? []).map((v) => violation(v, "unconnected")),
      ...(report.schematic_parity ?? []).map((v) => violation(v, "parity")),
    ]) as Extract<CheckResult, { ran: true }>),
    parity: true,
  };
}

/** Errors first, then warnings; within each, KiCad's order. */
export const ordered = (vs: readonly ReportViolation[]) =>
  [...vs].sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));

export type Severity = "error" | "warning";

/** KiCad's severities as the report shows them: an error, or a warning (anything else KiCad reports). */
export const severityOf = (v: ReportViolation): Severity => (v.severity === "error" ? "error" : "warning");

/** Etapa 15.2: the violations grouped by severity, errors first, each group in KiCad's order; empty groups left out. */
export function bySeverity(vs: readonly ReportViolation[]): { severity: Severity; violations: ReportViolation[] }[] {
  return (["error", "warning"] as const)
    .map((severity) => ({ severity, violations: vs.filter((v) => severityOf(v) === severity) }))
    .filter((g) => g.violations.length > 0);
}

/** The errors and warnings of several checks together (ERC and DRC), for the summary over a report. */
export function totals(results: readonly CheckResult[]): { errors: number; warnings: number } {
  return results.reduce(
    (sum, r) => (r.ran ? { errors: sum.errors + r.errors, warnings: sum.warnings + r.warnings } : sum),
    { errors: 0, warnings: 0 },
  );
}

/** Violation types with a plain-language explanation (pcb.json `violations.<type>`) and the handbook section behind it. */
export const EXPLAINED: Readonly<Record<string, string>> = {
  clearance: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc",
  unconnected_items: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc",
  shorting_items: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc",
  tracks_crossing: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc",
  courtyards_overlap: "worked-footprint-audit-from-package-drawing-to-manufacturable",
  solder_mask_bridge: "worked-footprint-audit-from-package-drawing-to-manufacturable",
  silk_over_copper: "guided-kicad-mini-tutorial-verified-gerber-drill-and-assembly",
  copper_edge_clearance: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc",
  net_conflict: "stage-8-footprints-pin-audit-and-erc",
  missing_footprint: "stage-8-footprints-pin-audit-and-erc",
  lib_footprint_issues: "guided-kicad-mini-tutorial-portable-libraries-and-a-custom-qfn",
  lib_symbol_issues: "guided-kicad-mini-tutorial-portable-libraries-and-a-custom-qfn",
  pin_not_connected: "stage-8-footprints-pin-audit-and-erc",
  power_pin_not_driven: "stage-8-footprints-pin-audit-and-erc",
  label_dangling: "guided-kicad-mini-tutorial-a-hierarchical-sensor-node-schematic",
  pin_to_pin: "stage-8-footprints-pin-audit-and-erc",
};
