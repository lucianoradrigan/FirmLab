import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

// The KiCad tutorials' generated videos (make tutorial-videos → .cache/tutorial-videos/public), at
// tutorial-videos/<file>: served in development, copied into dist/ by the build. Without them the
// tutorials simply show no video.

const DIR = "tutorial-videos";
const FILES = /^[\w-]+\.(mp4|webm|jpg|vtt|scenes\.json)$|^[\w-]+\.(en|es)\.vtt$|^manifest\.json$/;
const TYPES: Readonly<Record<string, string>> = {
  mp4: "video/mp4",
  webm: "video/webm",
  jpg: "image/jpeg",
  vtt: "text/vtt; charset=utf-8",
  json: "application/json",
};

const typeOf = (name: string) => TYPES[name.split(".").pop() ?? ""] ?? "application/octet-stream";

/** A byte range asked for by a video element ("bytes=0-" or "bytes=100-199"), within the file. */
export function byteRange(header: string | undefined, size: number): [number, number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

export function tutorialVideosPlugin(options: { dir: string }): Plugin {
  const dir = resolve(options.dir);
  const files = () => (existsSync(dir) ? readdirSync(dir).filter((f) => FILES.test(f)).sort() : []);
  return {
    name: "tutorial-videos",
    configureServer(server) {
      server.middlewares.use(`/${DIR}/`, (req, res, next) => {
        const name = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\//, "");
        const file = join(dir, name);
        if (!FILES.test(name) || !existsSync(file)) return next();
        const size = statSync(file).size;
        res.setHeader("Content-Type", typeOf(name));
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Cache-Control", "no-cache");
        const range = byteRange(req.headers.range, size);
        const body = readFileSync(file);
        if (range) {
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${range[0]}-${range[1]}/${size}`);
          res.end(body.subarray(range[0], range[1] + 1));
        } else res.end(body);
      });
    },
    generateBundle() {
      const found = files();
      for (const file of found) this.emitFile({ type: "asset", fileName: `${DIR}/${file}`, source: readFileSync(join(dir, file)) });
      if (found.includes("manifest.json")) this.info(`${found.filter((f) => f.endsWith(".mp4")).length} tutorial videos`);
      else this.warn("no tutorial videos (make tutorial-videos): the KiCad tutorials show none");
    },
  };
}
