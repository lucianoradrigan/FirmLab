import type { MotorShaft } from "@firmlab/sim-core/parts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Part } from "@/domain/integration";
import { liveOf, type PartLive } from "@/domain/parts/live";
import { pinText, sceneParts, type WaveColumn, waveOf } from "@/domain/parts/scene-live";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { useLoads } from "@/features/parts/sim/use-shafts";
import { VIEW_MS } from "@/features/emulator/use-live-view";
import { catalog } from "@/platform/module-registry";
import { type ProjectBoardRun, useProjectOff, useProjectRuns, useProjectViews } from "./project-live";
import styles from "./Views.module.css";

// Línea T, T2.6: the part chosen (in the 3D, the schematic, the diagram or the list): what it does,
// and its signals with their last second, read from the run's recording. A motor has its load.

const SPAN_MS = 1000;
const COLUMNS = 100;

interface Signal {
  readonly name: string;
  readonly pin: string;
  readonly text: string;
  readonly wave: readonly WaveColumn[] | null;
}

export function PartPanel(props: { readonly part: Part; /** The project's, to know what feeds it. */ readonly parts?: readonly Part[] | undefined; readonly label: string }) {
  const { t } = useTranslation("integration");
  const { part, parts: all } = props;
  const run = useProjectRuns().get(part.board);
  const view = useProjectViews().get(part.board);
  const off = useProjectOff();
  const [scene] = sceneParts(all ?? [part], part.board, catalog.module).filter((p) => p.id === part.id);
  const [signals, setSignals] = useState<readonly Signal[]>([]);
  const [shaft, setShaft] = useState<MotorShaft | null>(null);
  const wiring = JSON.stringify(scene?.pins ?? {});
  useEffect(() => {
    if (!run) return;
    const pins = Object.entries(JSON.parse(wiring) as Record<string, string>);
    const [wired] = sceneParts(all ?? [part], part.board, catalog.module).filter((p) => p.id === part.id);
    let before = "";
    const look = () => {
      const to = run.playback.position(performance.now());
      const next = pins.map(([name, pin]): Signal => ({ name, pin, text: pinText(run.playback.pins.stateAt(pin, to)), wave: waveOf(run.playback, pin, Math.max(0, to - SPAN_MS), to, COLUMNS) }));
      const s = wired ? run.shafts.at(wired, to) : null;
      const key = JSON.stringify([next, s && [Math.round(s.rpm), Math.round(s.currentMa), s.mode]]);
      if (key === before) return;
      before = key;
      setSignals(next);
      setShaft(s);
    };
    const id = window.setInterval(look, VIEW_MS);
    return () => window.clearInterval(id);
  }, [run, wiring, part, all]);

  return (
    <section className={styles.partPanel} aria-label={t("part.label", { part: props.label })}>
      <h4>{props.label}</h4>
      {run && view && scene ? (
        <div className={styles.partGrid}>
          <Doing
            key={part.id}
            id={part.id}
            run={run}
            shaft={shaft ?? undefined}
            name={props.label}
            live={liveOf(scene, view.pins, view.devices.get(part.id) ?? null, view.angles.get(scene.pins["SIGNAL"] ?? "") ?? null, off)}
          />
          <table className={styles.signals}>
            <caption>{t("part.signals")}</caption>
            <tbody>
              {signals.map((s) => (
                <tr key={s.name}>
                  <th scope="row">
                    {s.name} <small>{s.pin}</small>
                  </th>
                  <td>{s.wave ? <Wave columns={s.wave} /> : null}</td>
                  <td className={styles.signalNow}>{s.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.muted}>{t("part.still")}</p>
      )}
    </section>
  );
}

function Doing(props: { readonly id: string; readonly run: ProjectBoardRun; readonly name: string; readonly live: PartLive; readonly shaft: MotorShaft | undefined }) {
  const { shafts } = props.run;
  const loads = useLoads(shafts);
  return <PartLiveView name={props.name} live={props.live} shaft={props.shaft} controls={{ load: loads.get(props.id) ?? 0, onLoad: (v) => shafts.setLoad(props.id, v) }} readOnly />;
}

function Wave({ columns }: { readonly columns: readonly WaveColumn[] }) {
  const y = (v: number) => 18 - v * 16;
  const line = columns.map((c, i) => `${i ? "H" : "M"}${i} ${i ? "V" : ""}${y(c.busy ? 0 : c.mean)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${columns.length} 20`} preserveAspectRatio="none" className={styles.wave} aria-hidden="true">
      {columns.map((c, i) => (c.busy ? <rect key={i} x={i} y={2} width={1} height={16} opacity={0.25 + c.mean * 0.6} /> : null))}
      <path d={line} />
    </svg>
  );
}
