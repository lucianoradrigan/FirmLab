import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

// Etapa 14.3: Pyodide and the Pi's wheels, served by the site itself at pyodide/<version>/ (in
// development from node_modules and vendor/pi; the build copies them into dist/). No CDN: the Pi
// runs with the network cut once the page is loaded. The page loads them only when a Pi program
// runs (features/emulator/pi/pi.worker.ts).

/** Pyodide's files the worker needs (pyodide.mjs loads the rest from the same folder). */
export const PYODIDE_FILES = [
  "pyodide.mjs",
  "pyodide.asm.mjs",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
] as const;

const TYPES: Readonly<Record<string, string>> = {
  mjs: "text/javascript; charset=utf-8",
  wasm: "application/wasm",
  zip: "application/zip",
  json: "application/json",
  whl: "application/zip",
};

/** The wheels' expected hashes, from vendor/pi/README.md's table. */
export function wheelHashes(readme: string): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const m of readme.matchAll(/^\| `([\w.-]+\.whl)` \|[^\n]*?\| `([0-9a-f]{64})` \|/gm))
    if (m[1] && m[2]) out.set(m[1], m[2]);
  return out;
}

export function pyodidePlugin(options: { pyodide: string; wheels: string; version: string }): Plugin {
  const pyodide = resolve(options.pyodide);
  const wheelsDir = resolve(options.wheels);
  const base = `pyodide/${options.version}`;

  const installed = (JSON.parse(readFileSync(join(pyodide, "package.json"), "utf8")) as { version?: string }).version;
  if (installed !== options.version)
    throw new Error(`pyodide: node_modules has ${installed ?? "nothing"}, the site expects ${options.version}`);

  const hashes = wheelHashes(readFileSync(join(wheelsDir, "README.md"), "utf8"));
  // Etapa 18.7: a wheel that is one of Pyodide's own packages (NumPy) goes beside the lock file,
  // where loadPackage looks for it; the pure wheels (gpiozero…) go to wheels/.
  const lock = JSON.parse(readFileSync(join(pyodide, "pyodide-lock.json"), "utf8")) as { packages: Record<string, { file_name: string }> };
  const pyodidePackages = new Set(Object.values(lock.packages).map((p) => p.file_name));
  const servedAs = (w: string) => (pyodidePackages.has(w) ? w : `wheels/${w}`);
  const wheel = (name: string): Buffer => {
    const bytes = readFileSync(join(wheelsDir, name));
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (hashes.get(name) !== sha) throw new Error(`pyodide: ${name} does not match its sha256 in vendor/pi/README.md`);
    return bytes;
  };
  const files = (): [string, () => Buffer][] => [
    ...PYODIDE_FILES.map((f): [string, () => Buffer] => [f, () => readFileSync(join(pyodide, f))]),
    ...[...hashes.keys()].map((w): [string, () => Buffer] => [servedAs(w), () => wheel(w)]),
  ];

  return {
    name: "pyodide",
    configureServer(server) {
      server.middlewares.use(`/${base}/`, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\//, "");
        const found = files().find(([f]) => f === name);
        if (!found) return next();
        const body = found[1]();
        res.setHeader("Content-Type", TYPES[name.split(".").pop() ?? ""] ?? "application/octet-stream");
        res.setHeader("Content-Length", body.length);
        res.end(body);
      });
    },
    generateBundle() {
      for (const [name, read] of files()) this.emitFile({ type: "asset", fileName: `${base}/${name}`, source: read() });
    },
  };
}
