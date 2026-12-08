import { type ChangeEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type * as Three from "three";
import type { Board } from "@/domain/board";
import type { Stage3d } from "@/ui/stage3d/stage3d";
import {
  type CalibratedAnchor,
  type CalibrationFile,
  type CalibrationWarning,
  checkCalibration,
  lift,
  parseCalibration,
  sha256,
  toMm,
  toUnits,
  type Vec3,
} from "./calibrate";
import styles from "./Calibrator.module.css";

// Development only (BoardExplorer loads it with import.meta.env.DEV and #…?calibrate): pick a part,
// click the model, check the hit (mm in the board frame, normal, node, its size), move the part's
// point there, look from the top, bottom, side or the opening view, and export the points as JSON
// for board.json (`parts[].anchor`) or import a file back, checked against this board's model.

interface Hit {
  readonly at: Vec3;
  readonly normal: Vec3 | null;
  readonly node: string;
  readonly size: Vec3;
}

/** The file's own name of a mesh or its nearest named parent (three.js strips ":" from `name`). */
function nodeOf(object: Three.Object3D | null): string {
  for (let o = object; o; o = o.parent) {
    const name: unknown = o.userData["name"];
    if (typeof name === "string" && name) return name;
    if (o.name) return o.name;
  }
  return "";
}

const direction = (v: Three.Vector3): Vec3 => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];

const VIEWS = ["top", "bottom", "side", "iso"] as const;

export default function Calibrator({
  board,
  stage,
  root,
  points,
  parts,
}: {
  board: Board;
  stage: Stage3d | null;
  root: Three.Object3D | null;
  points: ReadonlyMap<string, Three.Vector3>;
  parts: readonly string[];
}) {
  const { t } = useTranslation("home");
  const [part, setPart] = useState(parts[0] ?? "");
  const [hit, setHit] = useState<Hit | null>(null);
  const [offset, setOffset] = useState(0);
  const [done, setDone] = useState<ReadonlyMap<string, CalibratedAnchor>>(new Map());
  const [sha, setSha] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<readonly CalibrationWarning[]>([]);
  const [bad, setBad] = useState(false);
  const src = "src" in board.model3d ? board.model3d.src : null;
  const model = src ?? ("procedural" in board.model3d ? `procedural:${board.model3d.procedural}` : "");

  // The model file's hash: a file made on another version of the model warns on import.
  useEffect(() => {
    if (!src) return;
    let live = true;
    fetch(src)
      .then((r) => r.arrayBuffer())
      .then(sha256)
      .then((h) => {
        if (live) setSha(h);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [src]);

  // A click (not a drag) on the canvas picks the surface under it.
  useEffect(() => {
    if (!stage) return;
    const canvas = stage.renderer.domElement;
    const onClick = (e: MouseEvent) => {
      if (!stage.wasClick()) return;
      const p = stage.pick(e.clientX, e.clientY);
      if (!p) return;
      setHit({ at: toMm(p.point), normal: p.normal ? direction(p.normal) : null, node: nodeOf(p.object), size: toMm(p.size) });
    };
    canvas.addEventListener("click", onClick);
    return () => canvas.removeEventListener("click", onClick);
  }, [stage]);

  const hasNode = (name: string) => {
    let found = false;
    root?.traverse((o) => {
      if (o.userData["name"] === name || o.name === name) found = true;
    });
    return found;
  };

  const place = (a: CalibratedAnchor) => {
    points.get(a.part)?.set(...toUnits(a.at));
    stage?.refresh();
  };

  const use = () => {
    if (!hit || !part) return;
    const a: CalibratedAnchor = { part, at: lift(hit.at, hit.normal, offset), normal: hit.normal, node: hit.node };
    place(a);
    setDone(new Map(done).set(part, a));
  };

  const look = (view: (typeof VIEWS)[number]) => {
    if (!stage) return;
    const { az, el } = stage.home;
    stage.look(az, view === "top" ? 1.55 : view === "bottom" ? -1.55 : view === "side" ? 0.05 : el);
  };

  const save = () => {
    const file: CalibrationFile = {
      format: "embedded-ia-anchors",
      version: 1,
      boardId: board.id,
      model,
      modelSha256: sha,
      anchors: [...done.values()],
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${board.id}-anchors.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const load = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    void f.text().then((text) => {
      const file = parseCalibration(text);
      setBad(!file);
      if (!file) return;
      setWarnings(checkCalibration(file, { boardId: board.id, modelSha256: src ? sha : null, parts, hasNode }));
      const next = new Map(done);
      for (const a of file.anchors) {
        if (!parts.includes(a.part)) continue;
        place(a);
        next.set(a.part, a);
      }
      setDone(next);
    });
  };

  // A model file whose callouts have no anchor node of their own: its points are the pack's guess.
  const unanchored = src && root ? parts.filter((p) => !hasNode(`anchor:${p}`)) : [];

  return (
    <section className={styles.panel} aria-label={t("board.calibrate.title")}>
      <h3>{t("board.calibrate.title")}</h3>
      <p className={styles.hint}>{t("board.calibrate.hint")}</p>
      <div className={styles.row}>
        <label>
          {t("board.calibrate.part")}
          <select value={part} onChange={(e) => setPart(e.target.value)}>
            {parts.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("board.calibrate.offset")}
          <input type="number" step={0.1} value={offset} onChange={(e) => setOffset(Number(e.target.value) || 0)} />
        </label>
        <button type="button" onClick={use} disabled={!hit}>
          {t("board.calibrate.use", { part })}
        </button>
      </div>
      <dl className={styles.hit}>
        <dt>{t("board.calibrate.hit")}</dt>
        <dd>{hit ? hit.at.join(", ") : t("board.calibrate.none")}</dd>
        <dt>{t("board.calibrate.normal")}</dt>
        <dd>{hit?.normal ? hit.normal.join(", ") : "—"}</dd>
        <dt>{t("board.calibrate.node")}</dt>
        <dd>{hit ? `${hit.node} (${hit.size.join(" × ")})` : "—"}</dd>
      </dl>
      <div className={styles.row}>
        {VIEWS.map((v) => (
          <button key={v} type="button" onClick={() => look(v)}>
            {t(`board.calibrate.views.${v}`)}
          </button>
        ))}
      </div>
      <div className={styles.row}>
        <button type="button" onClick={save} disabled={!done.size}>
          {t("board.calibrate.export", { count: done.size })}
        </button>
        <label className={styles.file}>
          {t("board.calibrate.import")}
          <input type="file" accept="application/json,.json" onChange={load} />
        </label>
        <code className={styles.sha}>{sha ? sha.slice(0, 12) : model}</code>
      </div>
      {bad || warnings.length || unanchored.length ? (
        <ul className={styles.warnings}>
          {bad ? <li>{t("board.calibrate.warnings.badFile")}</li> : null}
          {warnings.map((w) => (
            <li key={`${w.kind}-${"part" in w ? w.part : ""}`}>{t(`board.calibrate.warnings.${w.kind}`, { ...w })}</li>
          ))}
          {unanchored.map((p) => (
            <li key={`free-${p}`}>{t("board.calibrate.warnings.noAnchorNode", { part: p })}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
