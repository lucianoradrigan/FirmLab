import type { Plugin } from "vite";

// C2.10: the sensors' captures (packs' data.csv, 2 MB each) are left out of the offline copy and saved
// when a replay is first chosen. They get a name of their own: "data-*.js" also matched the theory's
// data.ts, which the first page imports, and the app did not open offline after the first visit.

export const CAPTURES = "assets/capture-*.js";
export const CAPTURE_URL = /\/assets\/capture-[^/]+\.js$/;

// Línea P, P8.1: the KiCad viewer (1.5 MB with its 3D part) is not in the offline copy either: it is
// kept when a reader first opens it.
export const VIEWER = "assets/kicad-viewer-*.js";
export const VIEWER_URL = /\/assets\/kicad-viewer-[^/]+\.js$/;
const isViewer = (id: string) => id.includes("/@wayrisignals/kicad-webview/");

export const chunkFileNames = (chunk: { readonly facadeModuleId: string | null; readonly moduleIds?: readonly string[] }): string => {
  if (chunk.facadeModuleId?.split("?")[0]?.endsWith("/data.csv")) return "assets/capture-[hash].js";
  if (chunk.moduleIds?.length && chunk.moduleIds.every(isViewer)) return "assets/kicad-viewer-[hash].js";
  return "assets/[name]-[hash].js";
};

export interface BuiltChunk {
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly imports: readonly string[];
}

/** What the first page needs, through its static imports, and is not saved for use offline. */
export function neededButNotSaved(chunks: readonly BuiltChunk[]): readonly string[] {
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const needed = new Set(chunks.filter((c) => c.isEntry).map((c) => c.fileName));
  for (const name of needed) for (const next of byName.get(name)?.imports ?? []) needed.add(next);
  return [...needed].filter((name) => CAPTURE_URL.test(`/${name}`) || VIEWER_URL.test(`/${name}`));
}

/** The build fails when the app would not open offline. */
export const offlinePlugin = (): Plugin => ({
  name: "firmlab-offline",
  apply: "build",
  generateBundle(_, bundle) {
    const missing = neededButNotSaved(Object.values(bundle).filter((c) => c.type === "chunk"));
    if (missing.length) this.error(`The first page needs chunks that are not saved for offline use: ${missing.join(", ")}`);
  },
});
