import { TUTORIAL_GROUPS } from "@/content/pcb-tutorials";
import { describe, expect, it } from "vitest";
import bmi270 from "../../../../../packs/components/bmi270/component.json";
import en from "@/locales/en/pcb.json";
import es from "@/locales/es/pcb.json";
import { EXPLAINED } from "@/domain/pcb/report";
import { EXERCISES, HINTS, startOf } from "@/domain/pcb/exercises";
import { CALCULATORS } from "./calculators";
import { REFERENCE_PROJECTS } from "./reference";

// The keys the PCB pages build from data (see i18n.ts): every one must exist in both catalogues.
const has = (catalogue: unknown, key: string) =>
  key.split(".").reduce<unknown>((node, k) => (node && typeof node === "object" ? (node as Record<string, unknown>)[k] : undefined), catalogue) !==
  undefined;

const KEYS = [
  ...CALCULATORS.flatMap((c) => {
    const result = c.compute(Object.fromEntries(c.fields.map((f) => [f.id, f.value])));
    return [
      `calc.${c.id}.title`,
      `calc.${c.id}.intro`,
      ...c.fields.map((f) => `calc.${c.id}.fields.${f.id}`),
      ...result.rows.map((r) => `calc.${c.id}.results.${r.id}`),
      ...(result.verdict === undefined ? [] : [`calc.${c.id}.ok`, `calc.${c.id}.fail`]),
      // Etapa 15.2: the I²C window can exist without the chosen pull-up inside it.
      ...(c.id === "i2c" ? [`calc.${c.id}.warn`] : []),
    ];
  }),
  // P8.5: the small exercises, every answer included.
  ...EXERCISES.flatMap((e) => [
    ...["title", "short", "task", "alt", "why", "learn"].map((k) => `exercises.${e.id}.${k}`),
    ...e.pieces.map((p) => `exercises.${e.id}.pieces.${p.id}`),
    ...e.check(startOf(e)).readings.map((r) => `exercises.${e.id}.readings.${r.id}`),
    ...["ok", ...e.states].map((s) => `exercises.${e.id}.states.${s}`),
    ...Array.from({ length: HINTS }, (_, i) => `exercises.${e.id}.hints.${i + 1}`),
  ]),
  ...Object.keys(EXPLAINED).map((type) => `violations.${type}`),
  ...bmi270.datasheet.find.map((f) => `parts.datasheet.what.${f.what}`),
  ...["calculators", "exercises", "faults", "reference", "check", "parts"].flatMap((h) => [`home.hub.${h}.title`, `home.hub.${h}.text`, `home.hub.${h}.when`]),
  ...["ok", "warn", "bad"].map((s) => `calc.status.${s}`),
  ...TUTORIAL_GROUPS.flatMap((g) => [`library.groups.${g}.title`, `library.groups.${g}.text`]),
  ...["schematic", "top", "bottom"].map((v) => `reference.alt.${v}`),
  ...["home.title", "kind.tutorial", "calc.title", "reference.title", "check.title", "parts.title"],
  ...REFERENCE_PROJECTS.flatMap((p) => [`reference.projects.${p}.name`, `check.sample.${p}`]),
  ...["failed", "not_zip", "too_large", "too_many_files", "unsafe_path", "no_project", "several_projects", "timeout", "kicad_failed"].map(
    (r) => `check.errors.${r}`,
  ),
];

describe("PCB catalogues", () => {
  it.each([["en", en], ["es", es]] as const)("%s has every key built from data", (_, catalogue) => {
    expect(KEYS.filter((k) => !has(catalogue, k))).toEqual([]);
  });
});
