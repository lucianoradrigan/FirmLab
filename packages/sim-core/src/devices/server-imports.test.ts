import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Línea P, P7.1: the device server runs in the emulator's container on sim-core's sources alone, with no
// node_modules: whatever it reaches may import Node's modules and its own files, and nothing else.
it("the device server needs no package", () => {
  const seen = new Set<string>();
  const foreign: string[] = [];
  const visit = (url: URL) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const text = readFileSync(url, "utf8");
    for (const m of text.matchAll(/^\s*(?:import|export)\s(?!type\s)[^;]*?from\s+"([^"]+)"/gm)) {
      const from = m[1] ?? "";
      if (from.startsWith(".")) visit(new URL(from, url));
      else if (!from.startsWith("node:")) foreign.push(`${url.pathname.split("/src/")[1]}: ${from}`);
    }
  };
  visit(new URL("./server.ts", import.meta.url));
  expect(seen.size).toBeGreaterThan(60);
  expect(foreign).toEqual([]);
});
