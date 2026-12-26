import type { EmulatorAdapter } from "@firmlab/sim-core";
import type { DeviceState } from "@firmlab/sim-core/parts";
import { type Sample, stepMetrics } from "@firmlab/sim-core/systems";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { POWER_LABS } from "@/content/power-labs";
import { alertsOf, packAdvice, packFits, pidLine, SYSTEM_LABS, type SystemControl, type SystemLab } from "@/content/system-labs";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { getBoard } from "@/platform/board-registry";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Switch } from "@/ui/Switch";
import type { WidgetProps } from "@/widgets/types";
import { type RunningPlant, runInPage } from "./run-in-page";
import { SystemDrawing } from "./SystemDrawing";
import { TimeChart, type TimeRow } from "./TimeChart";
import styles from "./systems.module.css";

const BOARD = "arduino-uno-r3";
const DEVICE = "system";
/** The device's state is charted this often, s: enough for the eye, few enough points. */
const EVERY = 0.1;

const start = (lab: SystemLab | undefined): Record<string, number> => Object.fromEntries((lab?.controls ?? []).map((c) => [c.id, c.initial]));
const toDevice = (c: SystemControl, v: number) => ({ [c.id === "kind" ? "load" : c.id]: c.kind === "slider" ? v * (c.scale ?? 1) : v });

/**
 * Línea T, T2c: the systems labs' preview. The student's program runs in avr8js; the plant it controls
 * (a motor with its encoder, a coil, a heater…) runs next to the CPU, edge by edge, and is shown with
 * its controls, its numbers and a chart. Every state has its text: the drawing repeats it.
 */
export function SystemPreview({ lesson }: WidgetProps) {
  const { t, i18n } = useTranslation("parts");
  const lab = SYSTEM_LABS[lesson.id] ?? POWER_LABS[lesson.id];
  const home = lab?.board ?? BOARD;
  const [board, setBoard] = useState(home);
  const adapter = useRef<EmulatorAdapter | null>(null);
  const plant = useRef<RunningPlant | null>(null);
  const [values, setValues] = useState(() => start(lab));
  // Read by the emulator's callbacks, which outlive a render.
  const latest = useRef(values);
  const [state, setState] = useState<DeviceState>({});
  const [rows, setRows] = useState<readonly TimeRow[]>([]);
  const stopPlant = () => {
    plant.current?.stop();
    plant.current = null;
  };
  useEffect(() => stopPlant, []);
  if (!lab) return null;
  const chart = lab.chart;
  const other = lab.also?.find((o) => o.board === board);

  const push = (row: TimeRow) => setRows((r) => [...r.filter((x) => x.t > row.t - (chart?.seconds ?? 0)), row]);

  /** The plant's state, whoever runs it: the engine or the page. */
  const listen = () => {
    let charted = -1;
    return (told: DeviceState) => {
      setState(told);
      const at = Number(told["t"] ?? 0);
      if (chart?.from !== "device" || (at >= charted && at - charted < EVERY)) return;
      charted = at;
      push({ t: at, v: chart.series.map((s) => Number(told[s.key ?? s.id] ?? 0)) });
    };
  };

  const onSession = (a: EmulatorAdapter) => {
    stopPlant();
    adapter.current = a;
    setState({});
    setRows([]);
    const tell = listen();
    if (other?.page) {
      plant.current = runInPage(a, { ...lab.device, pins: other.pins }, tell);
      for (const c of lab.controls) plant.current.input(toDevice(c, latest.current[c.id] ?? c.initial));
    } else {
      a.addDevice(DEVICE, lab.device.model, { ...(other?.pins ?? lab.device.pins) }, { ...lab.device.options });
      for (const c of lab.controls) a.deviceInput(DEVICE, toDevice(c, latest.current[c.id] ?? c.initial));
      a.onDevice((e) => {
        if (e.id === DEVICE) tell(e.state);
      });
    }
    let pending = "";
    a.onSerial(({ text, at }) => {
      const lines = (pending + text).split(/\r?\n/);
      pending = lines.pop() ?? "";
      if (chart?.from !== "pid") return;
      for (const line of lines) {
        const p = pidLine(line);
        if (p) push({ t: at / 1000, v: [p.target, p.measured, p.output] });
      }
    });
  };

  const set = (c: SystemControl, v: number) => {
    latest.current = { ...latest.current, [c.id]: v };
    setValues(latest.current);
    if (plant.current) plant.current.input(toDevice(c, v));
    else adapter.current?.deviceInput(DEVICE, toDevice(c, v));
  };

  const num = (v: unknown, digits = 2) => (typeof v === "number" ? v.toLocaleString(i18n.language, { maximumFractionDigits: digits }) : "–");
  /** A number with its unit, or a state in words. */
  const reading = (v: unknown, unit: string) => (typeof v === "string" ? t(`systems.states.${v as "ready"}`) : `${num(v)}${unit ? ` ${unit}` : ""}`);
  const word = (id: SystemControl["id"]) => t(`systems.words.${id}`);
  const choice = (id: SystemControl["id"], v: number) => {
    if (id === "kind") return t(`systems.kinds.${v as 0 | 1 | 2}`);
    if (id === "charger") return t(`systems.chargers.${v as 0 | 1 | 2 | 3}`);
    if (id === "magnet") return t(`systems.states.${(["none", "weak", "good", "strong"] as const)[v as 0 | 1 | 2 | 3]}`);
    return `${v}S`;
  };
  const live = Object.keys(state).length > 0;
  const alerts = alertsOf(state);
  const metrics = lab.step ? metricsOf(rows) : null;
  const running = live ? state : null;

  return (
    <div className={styles.wrap}>
      {lab.also ? (
        <ChoiceGroup
          label={t("systems.board")}
          value={board}
          onChange={(next) => {
            stopPlant();
            adapter.current = null;
            setState({});
            setRows([]);
            setBoard(next);
          }}
          choices={[home, ...lab.also.map((o) => o.board)].map((id) => ({ key: id, label: getBoard(id)?.display.short ?? id }))}
        />
      ) : null}
      <LazyEmulatorPanel key={board} board={board} lab={lesson.id} onSession={onSession} />
      {other?.page ? <p className={styles.note}>{t("systems.inPage")}</p> : null}
      <section className={styles.plant} aria-label={t("systems.plant")}>
        <div className={styles.view}>
          <SystemDrawing kind={lab.drawing} state={running} values={values} />
          <dl className={styles.readouts}>
            {lab.readouts.map((r) => (
              <div key={r.id}>
                <dt>{word(r.word ?? r.id)}</dt>
                <dd>{running ? reading(running[r.id], r.unit) : "–"}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className={styles.controls}>
          {lab.controls.map((c) =>
            c.kind === "switch" ? (
              <Switch key={c.id} label={word(c.word ?? c.id)} checked={values[c.id] === 1} onChange={(on) => set(c, on ? 1 : 0)} />
            ) : c.kind === "choice" ? (
              <ChoiceGroup
                key={c.id}
                label={word(c.word ?? c.id)}
                value={values[c.id] ?? c.initial}
                onChange={(v) => set(c, v)}
                choices={c.values.map((v) => ({ key: v, label: choice(c.id, v) }))}
              />
            ) : (
              <label key={c.id} className={styles.slider}>
                <span>{word(c.word ?? c.id)}</span>
                <input type="range" min={c.min} max={c.max} step={c.step} value={values[c.id] ?? c.initial} onChange={(e) => set(c, Number(e.target.value))} />
                <output>{`${num(values[c.id])} ${c.unit}`}</output>
              </label>
            ),
          )}
          {lab.orders.length ? (
            <div className={styles.orders} role="group" aria-label={t("systems.orders")}>
              {lab.orders.map((o) => (
                <button key={o} type="button" disabled={!live} onClick={() => adapter.current?.writeSerial(`${o}\n`)}>
                  <code>{o}</code>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>
      <div role="status" className={styles.alerts}>
        {alerts.map((a) => (
          <p key={a}>{t(`systems.alerts.${a}`)}</p>
        ))}
      </div>
      {chart ? (
        <TimeChart
          caption={t("systems.chart", { seconds: chart.seconds, unit: chart.unit })}
          rows={rows}
          seconds={chart.seconds}
          min={chart.min}
          max={chart.max}
          series={chart.series.map((s) => (s.id === "output" ? `${word(s.id)} (%)` : word(s.id)))}
        />
      ) : null}
      {lab.step ? (
        <dl className={styles.readouts}>
          <div>
            <dt>{t("systems.overshoot")}</dt>
            <dd>{metrics ? `${num(metrics.overshootPct, 1)} %` : "–"}</dd>
          </div>
          <div>
            <dt>{t("systems.settle")}</dt>
            <dd>{metrics ? (metrics.settleS === null ? t("systems.notYet") : `${num(metrics.settleS, 1)} s`) : "–"}</dd>
          </div>
          <div>
            <dt>{t("systems.finalError")}</dt>
            <dd>{metrics ? `${num(metrics.finalError, 1)} ${chart?.unit ?? ""}` : "–"}</dd>
          </div>
        </dl>
      ) : null}
      {lab.fit ? <PackFits cells={values["cells"] ?? 3} amps={values["amps"] ?? 0} /> : null}
      <p className={styles.note}>{t("systems.note")}</p>
    </div>
  );
}

/** The response since the last new target, from where the plant was at that moment. */
function metricsOf(rows: readonly TimeRow[]) {
  let from = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i]!.v[0] !== rows[i - 1]!.v[0]) from = i;
  const part = rows.slice(from);
  const samples: Sample[] = part.map((r) => ({ t: r.t, value: r.v[1] ?? 0 }));
  return samples.length ? stepMetrics(samples, samples[0]!.value, part[0]!.v[0] ?? 0) : null;
}

/** What this pack may feed, computed for it full and nearly empty; its fuse and the duty for a 6 V motor. */
function PackFits({ cells, amps }: { readonly cells: number; readonly amps: number }) {
  const { t, i18n } = useTranslation("parts");
  const advice = packAdvice(cells, amps);
  const n = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  return (
    <div className={styles.fits}>
      <table>
        <caption>{t("systems.fit.title", { cells, full: n(cells * 4.2), low: n(cells * 3) })}</caption>
        <tbody>
          {packFits(cells).map((f) => (
            <tr key={f.id} data-level={f.fit.level}>
              <th scope="row">{t(`systems.fit.loads.${f.id}`)}</th>
              <td>
                <strong>{t(`systems.fit.levels.${f.fit.level}`)}</strong> {f.fit.why ? t(`systems.fit.why.${f.fit.why}`) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>{t("systems.fit.duty", { duty: advice.duty })}</p>
      <p>{advice.fuse === null ? t("systems.fit.noFuse", { amps: n(amps) }) : t("systems.fit.fuse", { amps: n(amps), fuse: n(advice.fuse) })}</p>
      {advice.minutes === null ? null : <p>{t("systems.fit.minutes", { minutes: n(advice.minutes) })}</p>}
    </div>
  );
}
