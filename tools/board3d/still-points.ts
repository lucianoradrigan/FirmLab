// Etapa 21.6: the points of the explorer's still picture («mínima»): for each board rendered by
// renders.mjs, the camera and anchors the page handed over (<id>.camera.json) and the crop
// renders.py made (<id>.crop.json) become src/assets/board-renders/<id>.points.json, with each
// part's point as fractions of the picture. renders.sh runs it; by hand:
//   node tools/board3d/still-points.ts .cache/renders
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Mat4, stillPoints, type Vec3 } from "../../apps/web/src/features/home/board3d/still.ts";

interface Camera {
  readonly matrix: Mat4;
  readonly anchors: Record<string, Vec3>;
  readonly canvas: { readonly w: number; readonly h: number };
  readonly scale: number;
}

const folder = process.argv[2] ?? ".cache/renders";
const repo = resolve(import.meta.dirname, "../..");
const out = join(repo, "apps/web/src/assets/board-renders");
let n = 0;
for (const name of readdirSync(folder).filter((f) => f.endsWith(".camera.json"))) {
  const id = name.slice(0, -".camera.json".length);
  const cropFile = join(folder, `${id}.crop.json`);
  if (!existsSync(cropFile)) throw new Error(`${id}: no ${id}.crop.json (run renders.py first)`);
  const camera = JSON.parse(readFileSync(join(folder, name), "utf8")) as Camera;
  const crop = JSON.parse(readFileSync(cropFile, "utf8")) as { x: number; y: number; w: number; h: number };
  const file = stillPoints(id, camera.matrix, camera.anchors, camera.canvas, { scale: camera.scale, ...crop });
  const missing = Object.keys(camera.anchors).filter((p) => !(p in file.points));
  writeFileSync(join(out, `${id}.points.json`), `${JSON.stringify(file, null, 2)}\n`);
  console.log(`${id}: ${Object.keys(file.points).length} points${missing.length ? ` (off the picture: ${missing.join(", ")})` : ""}`);
  n++;
}
if (n === 0) throw new Error(`no *.camera.json in ${folder}`);
