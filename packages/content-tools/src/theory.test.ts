import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Block, CourseIndexSchema, type Inline, UnitSchema } from "@embedded-ia/pack-schema/theory";
import { describe, expect, it } from "vitest";
import { COURSES } from "./courses.ts";
import { countSectioning, flattenCourse } from "./latex.ts";

// The committed theory (packs/courses/<course>/theory/), checked against its LaTeX without pandoc:
// every section arrived, every document is valid, every link and figure points somewhere real.

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

function* walk(blocks: readonly Block[]): Generator<Block | Inline> {
  const inl = function* (xs: readonly Inline[]): Generator<Inline> {
    for (const i of xs) {
      yield i;
      if ("c" in i) yield* inl(i.c);
    }
  };
  for (const b of blocks) {
    yield b;
    switch (b.t) {
      case "h":
      case "p":
        yield* inl(b.c);
        break;
      case "list":
        for (const it of b.items) yield* walk(it);
        break;
      case "box":
        yield* inl(b.title ?? []);
        yield* walk(b.c);
        break;
      case "quote":
        yield* walk(b.c);
        break;
      case "fig":
        yield* inl(b.caption ?? []);
        break;
      case "table":
        yield* inl(b.caption ?? []);
        for (const row of [...b.head, ...b.rows]) for (const cell of row) yield* walk(cell.c);
        break;
      case "defs":
        for (const d of b.items) {
          yield* inl(d.term);
          yield* walk(d.c);
        }
        break;
      default:
        break;
    }
  }
}

describe.each(COURSES)("theory of $id", (course) => {
  const dir = join(ROOT, "packs/courses", course.id);
  const index = CourseIndexSchema.parse(JSON.parse(readFileSync(join(dir, "theory/index.json"), "utf8")));
  const units = new Map(
    readdirSync(join(dir, "theory/units")).map((f) => {
      const unit = UnitSchema.parse(JSON.parse(readFileSync(join(dir, "theory/units", f), "utf8")));
      return [unit.id, unit] as const;
    }),
  );

  it("has every \\part, \\chapter and \\section of the LaTeX", () => {
    const tex = flattenCourse(course, join(dir, "source")).tex;
    expect(index.stats.sectioning).toBe(countSectioning(tex));
    const listed = index.groups.flatMap((g) => g.units);
    expect(listed.map((u) => u.id).sort()).toEqual([...units.keys()].sort());
    expect(new Set(listed.map((u) => u.id)).size).toBe(listed.length);
  });

  it("links only to units and anchors that exist", () => {
    for (const unit of units.values()) {
      for (const node of walk([...unit.blocks, ...unit.notes.flat()])) {
        if (node.t !== "xref") continue;
        const target = units.get(node.unit);
        expect(target, `${unit.id} → ${node.unit}`).toBeDefined();
        if (node.anchor && target) {
          const anchors = [...walk(target.blocks)].flatMap((b) => ("id" in b && b.id ? [b.id] : []));
          expect(anchors, `${unit.id} → ${node.unit}#${node.anchor}`).toContain(node.anchor);
        }
      }
    }
  });

  it("ships every figure it shows, and only placeholders for excluded ones", () => {
    let shown = 0;
    for (const unit of units.values()) {
      for (const node of walk(unit.blocks)) {
        if (node.t !== "fig") continue;
        if (node.src) {
          shown++;
          expect(existsSync(join(dir, node.src)), node.src).toBe(true);
        } else {
          expect(node.missing).toBe("excluded");
          expect(node.caption?.length, `${unit.id}: an excluded figure keeps its citation`).toBeGreaterThan(0);
        }
      }
    }
    expect(shown).toBe(index.stats.figures + index.stats.tikz);
  });
});
