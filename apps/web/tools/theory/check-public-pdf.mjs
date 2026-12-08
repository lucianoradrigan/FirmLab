// make theory-pdf, step 2 (web container): checks the public PDFs and writes, per book, the page
// of every theory unit, read from the PDF's outline (hyperref bookmarks).
//
// Fails when: a book is missing; the build is not the public variant; the number of excluded
// figures replaced is not the number the .tex files reference (excluded-media.txt); the PDF has
// no outline or embeds files; or fewer than 90 % of the units are found in the outline.
// Output: .cache/theory-pdf/public/<book>.pages.json  { "unit-id": [page, top], … } (top: the
// heading's height on the page in PDF units, or null)
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { mapOutline } from "./outline.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const out = join(repo, ".cache/theory-pdf/public");
const excluded = readFileSync(join(repo, "packs/courses/excluded-media.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => new RegExp(l));
const fail = (message) => {
  console.error(`theory-pdf: ${message}`);
  process.exit(1);
};

const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
if (manifest.variant !== "public") fail(`manifest is ${manifest.variant}, not public`);

function texFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? texFiles(join(dir, e.name)) : e.name.endsWith(".tex") ? [join(dir, e.name)] : [],
  );
}
const FIGURE = /\\(?:includegraphics|handbookfigure)(?:\[[^\]]*\])?\{([^}]+)\}/g;

for (const book of manifest.books) {
  const pdfPath = join(out, book.file);
  if (!existsSync(pdfPath)) fail(`${book.file} is missing`);
  const source = join(repo, "packs/courses", book.id, "source");
  const refs = new Set(texFiles(source).flatMap((f) => [...readFileSync(f, "utf8").matchAll(FIGURE)].map((m) => m[1])));
  const expected = [...refs].filter((r) => excluded.some((x) => x.test(r))).length;
  if (book.excluded !== expected) fail(`${book.id}: ${book.excluded} figures replaced, the source references ${expected} excluded`);

  const task = getDocument({ data: new Uint8Array(readFileSync(pdfPath)), verbosity: 0 });
  const pdf = await task.promise;
  const attachments = await pdf.getAttachments();
  if (attachments && Object.keys(attachments).length) fail(`${book.id}: the PDF embeds files`);
  const outline = await pdf.getOutline();
  if (!outline?.length) fail(`${book.id}: the PDF has no outline (hyperref bookmarks)`);
  const flat = [];
  const walk = async (items, level) => {
    for (const item of items) {
      const dest = typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest;
      const page = dest?.[0] ? (await pdf.getPageIndex(dest[0])) + 1 : null;
      // /XYZ left top zoom: where on the page the heading is (PDF units from the bottom).
      const top = dest?.[1]?.name === "XYZ" && typeof dest[3] === "number" ? Math.round(dest[3]) : null;
      flat.push({ title: item.title, level, page, top });
      if (item.items?.length) await walk(item.items, level + 1);
    }
  };
  await walk(outline, 0);
  const index = JSON.parse(readFileSync(join(repo, "packs/courses", book.id, "theory/index.json"), "utf8"));
  const { pages, missing } = mapOutline(index, flat);
  const units = index.groups.reduce((n, g) => n + g.units.length, 0);
  writeFileSync(join(out, `${book.id}.pages.json`), JSON.stringify(pages) + "\n");
  console.log(
    `${book.id}: ${book.pages} páginas, ${(statSync(pdfPath).size / 1048576).toFixed(1)} MB, ${flat.length} marcadores, ` +
      `${units - missing.length}/${units} unidades con página, ${book.excluded} figuras excluidas (fuente: ${expected})`,
  );
  if (missing.length > units * 0.1) fail(`${book.id}: ${missing.length} units not found in the outline: ${missing.slice(0, 8).join(", ")}`);
  await task.destroy();
}
console.log("theory-pdf: variante pública verificada");
