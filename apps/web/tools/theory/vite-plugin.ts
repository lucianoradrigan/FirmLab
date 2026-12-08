import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { Plugin } from "vite";

// The theory's figures and files (packs/courses/<course>/source/…, theory/figures/…), served at
// theory-media/<course>/<path>. They stay where the handbook keeps them: dev serves them from
// there; the build emits only the ones some unit shows or links to (the unit JSON lists them), so
// the rest of a handbook's assets never ship.

const DIR = "theory-media";
const TYPES: Readonly<Record<string, string>> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf",
};
const MEDIA = /"src":"((?:source|theory\/figures)\/[^"]+)"|"href":"media:([^"]+)"/g;

/** Every media path the course's units use, relative to the course folder. */
export function usedMedia(courseDir: string): string[] {
  const units = join(courseDir, "theory/units");
  if (!existsSync(units)) return [];
  const used = new Set<string>();
  for (const file of readdirSync(units)) {
    for (const m of readFileSync(join(units, file), "utf8").matchAll(MEDIA)) used.add(m[1] ?? m[2] ?? "");
  }
  used.delete("");
  return [...used].sort();
}

const PDF_DIR = "theory-pdf";
const PDF_FILES = /^[\w-]+\.(pdf|pages\.json)$|^manifest\.json$/;

/**
 * Also the handbooks' PDF (make theory-pdf → .cache/theory-pdf/public), at theory-pdf/<file>: as
 * files, never in a JS chunk. Without them the reader opens in Web view and says how to build them.
 */
export function theoryPlugin(options: { courses: string; pdfs?: string }): Plugin {
  const root = resolve(options.courses);
  const pdfs = options.pdfs ? resolve(options.pdfs) : null;
  const pdfFiles = () => (pdfs && existsSync(pdfs) ? readdirSync(pdfs).filter((f) => PDF_FILES.test(f)) : []);
  const courses = () =>
    existsSync(root) ? readdirSync(root).filter((c) => existsSync(join(root, c, "theory/index.json"))) : [];

  return {
    name: "theory-media",
    configureServer(server) {
      server.middlewares.use(`/${PDF_DIR}/`, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\//, "");
        if (!pdfs || !PDF_FILES.test(name) || !existsSync(join(pdfs, name))) return next();
        res.setHeader("Content-Type", name.endsWith(".pdf") ? "application/pdf" : "application/json");
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(join(pdfs, name)));
      });
      server.middlewares.use(`/${DIR}/`, (req, res, next) => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\//, "");
        const file = normalize(join(root, path));
        const [course = "", ...rest] = path.split("/");
        const type = TYPES[extname(file).toLowerCase()];
        // Only a course's own sources or figures, never a path that climbs out of it.
        if (!type || !file.startsWith(join(root, course) + sep) || !/^(source|theory)$/.test(rest[0] ?? "") || !existsSync(file))
          return next();
        res.setHeader("Content-Type", type);
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      let n = 0;
      for (const course of courses()) {
        for (const path of usedMedia(join(root, course))) {
          this.emitFile({ type: "asset", fileName: `${DIR}/${course}/${path}`, source: readFileSync(join(root, course, path)) });
          n++;
        }
      }
      this.info(`${n} theory figures and files`);
      const books = pdfFiles();
      for (const file of books) {
        this.emitFile({ type: "asset", fileName: `${PDF_DIR}/${file}`, source: readFileSync(join(pdfs ?? "", file)) });
      }
      if (books.length) this.info(`${books.filter((f) => f.endsWith(".pdf")).length} handbook PDFs (Book view)`);
      else this.warn("no handbook PDFs (make theory-pdf): the theory reader opens in Web view");
    },
  };
}
