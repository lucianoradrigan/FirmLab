import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";
import { collectFirmware, type FirmwareEnv } from "./collect.ts";
import { collectBlocks, collectHandbookLabs } from "./handbook.ts";
import { detectLayout } from "./layout.ts";

// Ships the firmware sources next to the guide so the code reader always shows the code that is
// actually flashed, without copying it into this project:
//   firmware/index.json      every env with its file list and line counts (small, for overviews)
//   firmware/<env>.json      one env's files with their text (fetched when you open its code)
// Dev: served from memory and re-read on every request; edits in the checkout reload the page.
// Build: emitted as static assets into dist/firmware/.

const DIR = "firmware";

const indexOf = (envs: readonly FirmwareEnv[]) => ({
  envs: envs.map(({ env, about, files }) => ({
    env,
    about,
    files: files.map(({ path, role, group, lines }) => ({ path, role, group, lines })),
  })),
});

// `required`: fail the build when no firmware is found, instead of shipping an empty code reader.
// `handbook`: the course handbook's lab projects, added as environments named after their folder.
// `courseLabs`: a folder of the course's own lab projects (packs/firmware/arduino-uno-r3/labs).
// `blocks`: the block library (packs/blocks, Etapa 16.4), one environment "BLK-<id>" per block.
export function firmwarePlugin(options: {
  root: string;
  handbook?: string;
  /** The corrected files of the handbook's labs that do not build (packs/firmware/handbook-fixes). */
  handbookFixes?: string;
  courseLabs?: string;
  blocks?: string;
  /** Labs whose C runs as WebAssembly without a block (packs/wasm-labs, línea T): lab id → folder. */
  extra?: Readonly<Record<string, string>>;
  required?: boolean;
}): Plugin {
  const root = resolve(options.root);
  const handbook = options.handbook ? resolve(options.handbook) : null;
  const courseLabs = options.courseLabs ? resolve(options.courseLabs) : null;
  const blocks = options.blocks ? resolve(options.blocks) : null;
  const collect = () => {
    // The Raspberry Pi gateway lab sits beside 09_expanded, in lab_projects/06_rpi_gateway.
    // The course's own labs (the Arduino Uno's UNO-0x, Etapa 11.1): one environment per folder.
    const own = courseLabs && existsSync(courseLabs)
      ? Object.fromEntries(readdirSync(courseLabs).map((id) => [id, resolve(courseLabs, id)]))
      : {};
    const labs = [
      ...(handbook ? collectHandbookLabs(handbook, { "RPI-GW": resolve(handbook, "../06_rpi_gateway"), ...own, ...options.extra }, options.handbookFixes) : []),
      ...(blocks ? collectBlocks(blocks) : []),
    ];
    if (!detectLayout(root)) {
      console.warn(`[firmware] no labs/ folder in ${root}: the code reader will be empty`);
      return labs;
    }
    return [...collectFirmware(root), ...labs];
  };
  const documents = (envs: readonly FirmwareEnv[]) =>
    new Map<string, unknown>([
      ["index.json", indexOf(envs)],
      ...envs.map((e) => [`${e.env}.json`, e] as const),
    ]);

  return {
    name: "bench-firmware",
    configureServer(server) {
      for (const sub of ["labs", "kit", "src", "lib", "include", "platformio.ini"])
        server.watcher.add(join(root, sub));
      if (handbook) server.watcher.add(handbook);
      if (courseLabs) server.watcher.add(courseLabs);
      if (blocks) server.watcher.add(blocks);
      server.watcher.on("change", (file) => {
        if (file.startsWith(root) || (handbook && file.startsWith(handbook)) || (courseLabs && file.startsWith(courseLabs)) || (blocks && file.startsWith(blocks)))
          server.ws.send({ type: "full-reload" });
      });
      server.middlewares.use(`/${DIR}/`, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? "").split("?")[0]?.replace(/^\//, "") ?? "");
        const doc = documents(collect()).get(name);
        if (doc === undefined) return next();
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(doc));
      });
    },
    generateBundle() {
      const envs = collect();
      if (options.required && envs.length === 0) {
        this.error(
          `no firmware found in ${root}. The esp-labs checkout is not available here: build locally ` +
            "and upload it with `pnpm deploy:prod` / `pnpm deploy:preview` (see README, Deploy to Vercel).",
        );
      }
      for (const [name, doc] of documents(envs)) {
        this.emitFile({ type: "asset", fileName: `${DIR}/${name}`, source: JSON.stringify(doc) });
      }
      this.info(`${envs.length} firmware environments from ${root}`);
    },
  };
}
