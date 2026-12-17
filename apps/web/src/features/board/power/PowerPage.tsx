import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Board } from "@/domain/board";
import { useChipContent } from "@/features/chip/hooks/use-chip-content";
import { useNumber } from "@/features/chip/hooks/use-format";
import { currentIn, moduleFor } from "@/features/chip/logic/sensor-sheets";
import { useModuleText } from "@/features/integration/module-text";
import { unitHref } from "@/features/theory/data";
import { useActiveBoard, useBoardList } from "@/platform/board-store";
import { CHIPS } from "@/platform/chip-registry";
import { moduleList } from "@/platform/module-registry";
import { onboardSensors } from "@/platform/onboard-sensors";
import { Icon } from "@/ui/Icon";
import page from "@/features/chip/pages/page.module.css";
import { batteryHours, budget, digitsFor, type Figure, figureOf, restingMode, shares, spanOf } from "./power-budget";
import styles from "./PowerPage.module.css";

/** The handbook unit that works the same estimate by hand (chapter 54.2). */
const THEORY = unitHref("firmware-v9", "persistence-energy-management-safe-updates-and-lifecycle", "power-states-and-realistic-energy-calculations");

/** A cited mode the calculator can use: its name and its figure. */
interface Mode {
  readonly id: string;
  readonly name: string;
  readonly figure: Figure;
  readonly ma: number;
  readonly keepsOn: readonly string[];
}

/** The sensors with published currents: the parts the calculator can add to the cycle. */
const powered = (): readonly ModulePack[] => moduleList().filter((m) => m.kind === "sensor" && m.power?.length);

/**
 * #/boards/power: the average current of a repeating cycle on a board and how long a battery lasts
 * at it. The chip's modes and the sensors' currents are the cited figures of the Datasheet and
 * Sensors pages; the student only gives times, a constant extra draw and the battery.
 */
export function PowerPage() {
  const { t } = useTranslation();
  const active = useActiveBoard();
  const boards = useBoardList();
  const [boardId, setBoardId] = useState(active.id);
  const board = boards.find((b) => b.id === boardId) ?? active;
  return (
    <div className={page.page}>
      <header className={page.hero}>
        <p className={page.kicker}>{t("power.kicker")}</p>
        <h1 className={page.title}>{t("power.title")}</h1>
        <p className={page.lead}>{t("power.lead")}</p>
        <label className={styles.boardPick}>
          <span>{t("power.board")}</span>
          <select value={board.id} onChange={(e) => setBoardId(e.target.value)}>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.display.short}
              </option>
            ))}
          </select>
        </label>
      </header>
      {CHIPS.has(board.mcu) ? (
        <Suspense fallback={<p className={page.note}>{t("power.loading")}</p>}>
          {/* A new board starts a new cycle: its modes are not the last board's. */}
          <Calculator key={board.id} board={board} />
        </Suspense>
      ) : (
        <p className={page.note}>{t("power.noChip")}</p>
      )}
    </div>
  );
}

interface PhaseState {
  readonly key: number;
  readonly mode: string;
  readonly seconds: string;
}
interface SensorState {
  readonly id: string;
  readonly on: boolean;
  readonly active: number;
  readonly rest: number;
  readonly seconds: string;
}

const parse = (s: string): number => {
  const n = Number(s.replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : Number.NaN;
};

/** The modes of a sensor, with their index in its pack (its translated name's key). */
const sensorModes = (m: ModulePack) =>
  (m.power ?? []).flatMap((p, i) => {
    const figure = figureOf(p.currentMa);
    return figure ? [{ i, figure }] : [];
  });

function defaultSensor(m: ModulePack): SensorState {
  const modes = sensorModes(m);
  const high = modes.reduce((a, b) => (b.figure.ma > a.figure.ma ? b : a), modes[0] ?? { i: 0, figure: { ma: 0, isMax: false } });
  const low = modes.reduce((a, b) => (b.figure.ma < a.figure.ma ? b : a), modes[0] ?? { i: 0, figure: { ma: 0, isMax: false } });
  return { id: m.id, on: true, active: high.i, rest: low.i, seconds: "1" };
}

function Calculator({ board }: { board: Board }) {
  const { t } = useTranslation();
  const { t: tc } = useTranslation("chip");
  const plainC = tc as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  const num = useNumber();
  const text = useModuleText();
  const chip = useChipContent(board.mcu);
  const modes: readonly Mode[] = chip.power.flatMap((m) =>
    m.currentMa ? [{ id: m.id, name: m.name, figure: { ma: m.currentMa.typ, isMax: false }, ma: m.currentMa.typ, keepsOn: m.keepsOn }] : [],
  );
  const unpublished = chip.power.filter((m) => !m.currentMa).map((m) => m.name);
  const catalogue = powered();

  // An example cycle to start from: the first (busiest) mode for a second, then the quietest mode the
  // chip can wake from for the rest of a minute.
  const lowest = restingMode(modes);
  const first = modes[0];
  const [phases, setPhases] = useState<readonly PhaseState[]>(() =>
    !first
      ? []
      : lowest && lowest.id !== first.id
        ? [
            { key: 1, mode: first.id, seconds: "1" },
            { key: 2, mode: lowest.id, seconds: "59" },
          ]
        : [{ key: 1, mode: first.id, seconds: "60" }],
  );
  const [nextKey, setNextKey] = useState(3);
  const [sensors, setSensors] = useState<readonly SensorState[]>(() =>
    onboardSensors(board.id).flatMap((s) => {
      const m = moduleFor(s.name, catalogue);
      return m ? [defaultSensor(m)] : [];
    }),
  );
  const [extra, setExtra] = useState("0");
  const [capacity, setCapacity] = useState("2000");

  if (!modes.length) return <p className={page.note}>{t("power.noModes", { chip: chip.about.name })}</p>;

  const modeOf = (id: string) => modes.find((m) => m.id === id) ?? modes[0];
  const moduleOf = (id: string) => catalogue.find((m) => m.id === id);
  const usedSensors = sensors.filter((s) => s.on && moduleOf(s.id));
  const loads = usedSensors.map((s) => {
    const m = moduleOf(s.id);
    const figure = (i: number) => (m?.power?.[i] ? figureOf(m.power[i].currentMa) : undefined);
    return { activeMa: figure(s.active)?.ma ?? 0, restMa: figure(s.rest)?.ma ?? 0, activeSeconds: parse(s.seconds) };
  });
  const result = budget(
    phases.map((p) => ({ ma: modeOf(p.mode)?.figure.ma ?? 0, seconds: parse(p.seconds) })),
    loads,
    parse(extra),
  );
  const hours = result ? batteryHours(parse(capacity), result.totalMa) : null;
  const usesMax = usedSensors.some((s) => {
    const m = moduleOf(s.id);
    return [s.active, s.rest].some((i) => (m?.power?.[i] ? figureOf(m.power[i].currentMa)?.isMax : false));
  });
  const ma = (v: number) => {
    const c = currentIn(v);
    return `${num(c.value, digitsFor(c.value))} ${c.unit}`;
  };
  const modeName = (m: ModulePack, i: number) => plainC(`sensors.modes.${m.id}.${i}`, { defaultValue: m.power?.[i]?.mode ?? "" });
  const addable = catalogue.filter((m) => !sensors.some((s) => s.id === m.id));
  const setSensor = (id: string, patch: Partial<SensorState>) =>
    setSensors((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const share = result ? shares(result) : null;

  return (
    <>
      <section className={page.tight} aria-labelledby="power-chip">
        <h2 id="power-chip" className={page.h2}>
          {t("power.chipTitle", { chip: chip.about.name })}
        </h2>
        <p className={page.note}>{t("power.chipHint")}</p>
        <ol className={styles.rows}>
          {phases.map((p, i) => (
            <li key={p.key} className={styles.row}>
              <label className={styles.field}>
                <span>{t("power.phase", { n: i + 1 })}</span>
                <select value={p.mode} onChange={(e) => setPhases((all) => all.map((x) => (x.key === p.key ? { ...x, mode: e.target.value } : x)))}>
                  {modes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {ma(m.figure.ma)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span>{t("power.seconds")}</span>
                <input
                  inputMode="decimal"
                  value={p.seconds}
                  aria-invalid={Number.isNaN(parse(p.seconds))}
                  onChange={(e) => setPhases((all) => all.map((x) => (x.key === p.key ? { ...x, seconds: e.target.value } : x)))}
                />
              </label>
              <button
                type="button"
                className={styles.remove}
                aria-label={t("power.removePhase", { n: i + 1 })}
                disabled={phases.length < 2}
                onClick={() => setPhases((all) => all.filter((x) => x.key !== p.key))}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ol>
        <p>
          <button
            type="button"
            className={styles.add}
            onClick={() => {
              const mode = lowest ?? modes[0];
              if (mode) setPhases((all) => [...all, { key: nextKey, mode: mode.id, seconds: "1" }]);
              setNextKey((k) => k + 1);
            }}
          >
            {t("power.addPhase")}
          </button>
        </p>
        {unpublished.length ? <p className={page.note}>{t("power.unpublished", { modes: unpublished.join(", ") })}</p> : null}
      </section>

      <section className={page.tight} aria-labelledby="power-sensors">
        <h2 id="power-sensors" className={page.h2}>
          {t("power.sensorsTitle")}
        </h2>
        <p className={page.note}>{t("power.sensorsHint")}</p>
        {sensors.length ? (
          <ul className={styles.rows}>
            {sensors.map((s) => {
              const m = moduleOf(s.id);
              if (!m) return null;
              const list = sensorModes(m);
              return (
                <li key={s.id} className={styles.sensor} data-off={!s.on || undefined}>
                  <label className={styles.check}>
                    <input type="checkbox" checked={s.on} onChange={(e) => setSensor(s.id, { on: e.target.checked })} />
                    <strong>{text.name(m.id)}</strong>
                  </label>
                  <label className={styles.field}>
                    <span>{t("power.sensorActive")}</span>
                    <select value={s.active} disabled={!s.on} onChange={(e) => setSensor(s.id, { active: Number(e.target.value) })}>
                      {list.map(({ i, figure }) => (
                        <option key={i} value={i}>
                          {modeName(m, i)} · {figure.isMax ? "≤ " : ""}
                          {ma(figure.ma)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>{t("power.sensorSeconds")}</span>
                    <input
                      inputMode="decimal"
                      value={s.seconds}
                      disabled={!s.on}
                      aria-invalid={Number.isNaN(parse(s.seconds))}
                      onChange={(e) => setSensor(s.id, { seconds: e.target.value })}
                    />
                  </label>
                  <label className={styles.field}>
                    <span>{t("power.sensorRest")}</span>
                    <select value={s.rest} disabled={!s.on} onChange={(e) => setSensor(s.id, { rest: Number(e.target.value) })}>
                      {list.map(({ i, figure }) => (
                        <option key={i} value={i}>
                          {modeName(m, i)} · {figure.isMax ? "≤ " : ""}
                          {ma(figure.ma)}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={page.note}>{t("power.noSensors", { board: board.display.short })}</p>
        )}
        {addable.length ? (
          <label className={styles.boardPick}>
            <span>{t("power.addSensor")}</span>
            <select
              value=""
              onChange={(e) => {
                const m = moduleOf(e.target.value);
                if (m) setSensors((all) => [...all, defaultSensor(m)]);
              }}
            >
              <option value="">{t("power.pickSensor")}</option>
              {addable.map((m) => (
                <option key={m.id} value={m.id}>
                  {text.name(m.id)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <p className={page.note}>
          <Link to="/boards/sensors">{t("power.sensorSheets")}</Link>
        </p>
      </section>

      <section className={page.tight} aria-labelledby="power-rest">
        <h2 id="power-rest" className={page.h2}>
          {t("power.restTitle")}
        </h2>
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>{t("power.extra")}</span>
            <input inputMode="decimal" value={extra} aria-invalid={Number.isNaN(parse(extra))} onChange={(e) => setExtra(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>{t("power.capacity")}</span>
            <input
              inputMode="decimal"
              value={capacity}
              aria-invalid={!(parse(capacity) > 0)}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section className={page.tight} aria-labelledby="power-result">
        <h2 id="power-result" className={page.h2}>
          {t("power.resultTitle")}
        </h2>
        <div className={styles.result} aria-live="polite">
          {result ? (
            <>
              <dl className={styles.figures}>
                <div>
                  <dt>{t("power.average")}</dt>
                  <dd>{ma(result.totalMa)}</dd>
                </div>
                <div>
                  <dt>{t("power.cycle")}</dt>
                  <dd>{t("power.secondsValue", { value: num(result.cycleSeconds) })}</dd>
                </div>
                <div>
                  <dt>{t("power.life", { capacity: num(parse(capacity) || 0) })}</dt>
                  <dd>{hours === null ? "—" : lifeText(hours, num, plain)}</dd>
                </div>
              </dl>
              {share ? (
                <>
                  <div className={styles.bar} role="img" aria-label={t("power.shareLabel")}>
                    <span style={{ inlineSize: `${share.chip * 100}%` }} data-part="chip" />
                    {share.loads.map((v, i) => (
                      <span key={usedSensors[i]?.id ?? i} style={{ inlineSize: `${v * 100}%` }} data-part={i % 2 ? "b" : "a"} />
                    ))}
                    <span style={{ inlineSize: `${share.extra * 100}%` }} data-part="extra" />
                  </div>
                  <ul className={styles.legend}>
                    <li data-part="chip">
                      {chip.about.name}: {ma(result.chipMa)} ({num(share.chip * 100, 1)} %)
                    </li>
                    {usedSensors.map((s, i) => (
                      <li key={s.id} data-part={i % 2 ? "b" : "a"}>
                        {text.name(s.id)}: {ma(result.loadsMa[i] ?? 0)} ({num((share.loads[i] ?? 0) * 100, 1)} %)
                      </li>
                    ))}
                    {result.extraMa > 0 ? (
                      <li data-part="extra">
                        {t("power.extraShort")}: {ma(result.extraMa)} ({num(share.extra * 100, 1)} %)
                      </li>
                    ) : null}
                  </ul>
                </>
              ) : null}
            </>
          ) : (
            <p>{t("power.invalid")}</p>
          )}
        </div>
        {usesMax ? <p className={page.note}>{t("power.usesMax")}</p> : null}
        <div className={styles.caveat}>
          <Icon name="warning" size={20} />
          <div>
            <p>
              <strong>{t("power.caveatTitle")}</strong> {t("power.caveat")}
            </p>
            <p>
              <Link to={THEORY}>{t("power.theory")}</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

function lifeText(
  hours: number,
  num: (v: number, d?: number) => string,
  t: (key: string, o?: Readonly<Record<string, unknown>>) => string,
): string {
  const span = spanOf(hours);
  return t(`power.span.${span.unit}`, { value: num(span.value, span.value < 10 ? 1 : 0) });
}
