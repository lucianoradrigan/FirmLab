#!/usr/bin/env node
// Etapa 18.1: the web's test suite with a watchdog. A test that blocks the event loop (a Python
// loop in Pyodide without JSPI, a synchronous wait) cannot be stopped by vitest's own timeouts:
// the suite would wait forever. This runs vitest in its own process group and, past the limit
// (VITEST_WATCHDOG_S, 900 s by default), kills it and names the files that started and never
// ended, so the run fails with a name instead of hanging. Arguments go to `vitest run`.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const limitS = Number(process.env.VITEST_WATCHDOG_S ?? 900);
const dir = mkdtempSync(join(tmpdir(), "vitest-watchdog-"));
const progress = join(dir, "progress.txt");
const started = Date.now();

const child = spawn(
  "npx",
  ["vitest", "run", "--reporter=default", `--reporter=${new URL("./watchdog-reporter.mjs", import.meta.url).pathname}`, ...process.argv.slice(2)],
  { stdio: "inherit", detached: true, env: { ...process.env, VITEST_WATCHDOG_FILE: progress } },
);

function unfinished() {
  let lines = [];
  try {
    lines = readFileSync(progress, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  const open = new Set();
  for (const line of lines) {
    const [what, ...rest] = line.split(" ");
    const name = rest.join(" ");
    if (what === "start") open.add(name);
    else open.delete(name);
  }
  return [...open];
}

const timer = setTimeout(() => {
  const files = unfinished();
  console.error(`\nwatchdog: the suite did not finish in ${limitS} s; stopped.`);
  console.error(files.length ? `Files that started and never ended:\n${files.map((f) => `  - ${f}`).join("\n")}` : "No test file had started.");
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    /* already gone */
  }
  rmSync(dir, { recursive: true, force: true });
  process.exit(124);
}, limitS * 1000);

child.on("exit", (code, signal) => {
  clearTimeout(timer);
  rmSync(dir, { recursive: true, force: true });
  if (process.env.VITEST_WATCHDOG_TIME) console.error(`watchdog: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  process.exit(code ?? (signal ? 1 : 0));
});
