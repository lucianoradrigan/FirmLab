import { bytesOf, CHIP_EXTENSION, CHIP_MAX_CHARS, CHIP_MAX_INPUTS, CHIP_MAX_REGISTERS, chipFile, chipOptions, type ChipProblem, type ChipTable, readChip } from "@firmlab/sim-core/parts";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { PROJECT_LAB } from "@/domain/codegen/runner";
import { CHIP_EXAMPLE, type ChipBoard, chipProgram } from "@/domain/parts/chip-program";
import { SerialTerminal } from "@/features/emulator/uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import { useEmulator } from "@/features/emulator/use-emulator";
import { Slider } from "@/features/parts/sim/Slider";
import { exampleHex } from "@/platform/part-examples";
import { Button, ButtonRow } from "@/ui/Button";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { ScrollBox } from "@/ui/ScrollBox";
import { useTerminalLog } from "@/ui/terminal/Terminal";
import { ArduinoLibraries } from "./ArduinoLibraries";
import { useChipText } from "./chip-store";
import styles from "./OwnChip.module.css";

// Línea P, P7.1: a chip of the student's own. Its table of registers is a text; only what its reader
// accepted reaches the emulator, and as numbers (sim-core, parts/own-chip.ts). The explorer runs without
// a server; the program written from the table is compiled by the course's one, like any sketch.

const DEVICE = "own-chip";
const EXPLORER = "i2c-explorer";
type Way = "explorer" | "uno" | "esp32";
const BOARD: Readonly<Record<Way, ChipBoard>> = { explorer: "arduino-uno-r3", uno: "arduino-uno-r3", esp32: "esp32-s3-devkitc1" };

interface ChipState {
  readonly values: readonly number[];
  readonly reads: number;
  readonly writes: number;
  readonly refused: number;
  readonly outside: number;
}

const hex = (n: number, digits: number) => `0x${n.toString(16).toUpperCase().padStart(digits, "0")}`;

export function OwnChip() {
  const { t, i18n } = useTranslation("own-chip");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const [text, setText] = useChipText(chipFile(CHIP_EXAMPLE[lang]));
  const id = useId();
  const result = readChip(text);
  const [way, setWay] = useState<Way>("explorer");
  const problem = (p: ChipProblem) => t(`problem.${p.code}`, { at: "at" in p ? p.at : "", max: CHIP_MAX_CHARS });

  const save = () => {
    if (!result.ok) return;
    const url = URL.createObjectURL(new Blob([chipFile(result.table)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `chip-${result.table.address.toLowerCase()}${CHIP_EXTENSION}`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const open = async (file: File | undefined) => {
    // A larger file is not read at all: what is kept is cut, and the reader says it is too long.
    if (file) setText(await file.slice(0, CHIP_MAX_CHARS * 4).text());
  };

  return (
    <article className={styles.page}>
      <header>
        <h2>{t("title")}</h2>
        <p>{t("lead")}</p>
        <p className={styles.note}>{t("limits")}</p>
      </header>
      <div className={styles.columns}>
        <section aria-labelledby={`${id}-table`} className={styles.section}>
          <h3 id={`${id}-table`}>{t("table.title")}</h3>
          <ButtonRow aria-label={t("table.title")}>
            <Button onClick={() => setText(chipFile(CHIP_EXAMPLE[lang]))}>{t("table.example")}</Button>
            <label className={styles.file}>
              <span>{t("table.open")}</span>
              <input type="file" accept="application/json,.json" className="visually-hidden" onChange={(e) => void open(e.target.files?.[0]).then(() => (e.target.value = ""))} />
            </label>
            <Button disabled={!result.ok} onClick={save}>
              {t("table.save")}
            </Button>
          </ButtonRow>
          <label htmlFor={`${id}-text`} className={styles.label}>
            {t("table.label")}
          </label>
          <textarea id={`${id}-text`} className={styles.code} dir="ltr" spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={22} value={text} aria-invalid={!result.ok} aria-describedby={`${id}-verdict`} onChange={(e) => setText(e.target.value)} />
          <div id={`${id}-verdict`} role="status" className={result.ok ? styles.good : styles.bad}>
            {result.ok ? (
              <p>{t("table.good", { name: result.table.name, address: result.table.address })}</p>
            ) : (
              <>
                <p>{t("table.bad")}</p>
                <ul>
                  {result.problems.map((p) => (
                    <li key={JSON.stringify(p)}>{problem(p)}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <p className={styles.note}>{t("table.saved")}</p>
          <details className={styles.libs}>
            <summary>{t("fields.title")}</summary>
            <ul>
              {(["address", "bytes", "access", "reset", "input"] as const).map((k) => (
                <li key={k}>{t(`fields.${k}`)}</li>
              ))}
              <li>{t("fields.size", { registers: CHIP_MAX_REGISTERS, inputs: CHIP_MAX_INPUTS })}</li>
            </ul>
          </details>
        </section>
        <section aria-labelledby={`${id}-run`} className={styles.section}>
          <h3 id={`${id}-run`}>{t("run.title")}</h3>
          <ChoiceGroup
            label={t("run.with")}
            value={way}
            onChange={setWay}
            choices={(["explorer", "uno", "esp32"] as const).map((key) => ({ key, label: t(`run.${key}`) }))}
          />
          {result.ok ? <Session key={way} way={way} table={result.table} /> : <p className={styles.note}>{t("run.fix")}</p>}
        </section>
      </div>
    </article>
  );
}

function Session({ way, table }: { readonly way: Way; readonly table: ChipTable }) {
  const { t } = useTranslation(["own-chip", "parts", "emulator"]);
  const board = BOARD[way];
  const inputs = table.inputs ?? [];
  const term = useTerminalLog();
  const monitor = useSerialMonitor(115200);
  const [state, setState] = useState<ChipState | null>(null);
  const [moved, setMoved] = useState<Readonly<Record<string, number>>>({});
  const valueOf = (i: (typeof inputs)[number]) => Math.min(i.max, Math.max(i.min, moved[i.id] ?? i.start));
  const written = chipProgram(table, board);
  const [own, setOwn] = useState<string | null>(null);
  const [ran, setRan] = useState<string | null>(null);
  const now = JSON.stringify(table);

  const emulator = useEmulator(board, (adapter) => {
    term.clear();
    setState(null);
    attachMonitor(monitor, adapter);
    adapter.addDevice(DEVICE, "own-chip", {}, { ...chipOptions(table), ...Object.fromEntries(inputs.map((i, n) => [`in${n}`, valueOf(i)])) });
    adapter.onDevice((e) => e.id === DEVICE && setState(e.state as unknown as ChipState));
    let pending = "";
    adapter.onSerial(({ text }) => {
      const { lines, pending: rest } = splitSerial(pending, monitor.hear(text));
      pending = rest;
      for (const line of lines) term.line(line, toneOf(line));
    });
  });
  const phase = emulator.phase;
  const running = phase.kind === "running" || phase.kind === "starting" || phase.kind === "building";
  const start = () => {
    setRan(now);
    if (way === "explorer") {
      const url = exampleHex(EXPLORER);
      if (url) void emulator.run(EXPLORER, {}, false, new URL(url, document.baseURI).href);
    } else void emulator.run(PROJECT_LAB, { "main.cpp": own ?? written });
  };
  const failed = phase.kind === "build-failed" ? phase.build.log : null;

  return (
    <div className={styles.session}>
      <p className={styles.note}>{way === "explorer" ? t("run.explorerHint", { address: table.address.slice(2).toUpperCase().padStart(2, "0") }) : t("run.programHint")}</p>
      {way === "explorer" ? null : (
        <details className={styles.libs}>
          <summary>{t("run.program")}</summary>
          <textarea aria-label={t("run.program")} className={styles.code} dir="ltr" spellCheck={false} rows={18} value={own ?? written} onChange={(e) => setOwn(e.target.value)} />
          <Button disabled={own === null} onClick={() => setOwn(null)}>
            {t("run.again")}
          </Button>
        </details>
      )}
      <ButtonRow aria-label={t("run.title")}>
        <Button onClick={() => (running ? emulator.stop() : start())}>{t(running ? "run.stop" : "run.start")}</Button>
      </ButtonRow>
      <p className={styles.note} role="status">
        {t(`parts:try.phase.${phase.kind === "build-failed" ? "buildFailed" : phase.kind === "failed" ? "error" : phase.kind}`, { reason: "reason" in phase ? phase.reason : "" })}
        {running && ran !== now ? ` ${t("run.changed")}` : ""}
      </p>
      {failed ? (
        <details className={styles.libs} open>
          <summary>{t("run.log")}</summary>
          <pre dir="ltr" className={styles.log}>
            {failed.slice(-4000)}
          </pre>
        </details>
      ) : null}
      {inputs.map((i, n) => (
        <Slider
          key={i.id}
          label={i.name}
          min={i.min}
          max={i.max}
          step={i.step ?? (i.max - i.min) / 100}
          value={valueOf(i)}
          unit={i.unit ?? ""}
          onChange={(v) => {
            setMoved((all) => ({ ...all, [i.id]: v }));
            emulator.deviceInput(DEVICE, { [`in${n}`]: v });
          }}
        />
      ))}
      <RegisterMap table={table} state={state} same={ran === now} />
      <SerialTerminal log={term} title={t("run.monitor")} monitor={monitor} capabilities={emulator.time.capabilities} onCommand={(line) => emulator.writeSerial(monitor.say(`${line}\n`))} />
      {way === "explorer" ? null : <ArduinoLibraries />}
    </div>
  );
}

/** The registers as a table, with what each holds while it runs. */
function RegisterMap({ table, state, same }: { readonly table: ChipTable; readonly state: ChipState | null; readonly same: boolean }) {
  const { t, i18n } = useTranslation("own-chip");
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 });
  const inputs = new Map((table.inputs ?? []).map((i) => [i.id, i]));
  const live = same ? state : null;
  const about = (r: ChipTable["registers"][number]): ReactNode => {
    const i = r.input === undefined ? undefined : inputs.get(r.input);
    const offset = r.offset ? ` ${r.offset < 0 ? "−" : "+"} ${number.format(Math.abs(r.offset))}` : "";
    return (
      <>
        {r.about}
        {i ? <small>{t("map.follows", { name: i.name, lsb: number.format(r.lsb ?? 1), offset, unit: i.unit ?? "" })}</small> : null}
      </>
    );
  };
  return (
    <>
      <ScrollBox label={t("map.title")}>
        <table className={styles.map}>
          <caption>{t("map.title")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("map.where")}</th>
              <th scope="col">{t("map.name")}</th>
              <th scope="col">{t("map.now")}</th>
              <th scope="col">{t("map.access")}</th>
              <th scope="col">{t("map.meaning")}</th>
            </tr>
          </thead>
          <tbody>
            {table.registers.map((r, n) => (
              <tr key={r.name}>
                <td dir="ltr">
                  {hex(Number(r.address), 2)}
                  {bytesOf(r) === 2 ? `–${hex(Number(r.address) + 1, 2)}` : ""}
                </td>
                <th scope="row" dir="ltr">
                  {r.name}
                </th>
                <td dir="ltr">{live ? hex(live.values[n] ?? 0, bytesOf(r) * 2) : "—"}</td>
                <td>{t(`map.${r.access ?? "r"}`)}</td>
                <td>{about(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      {live ? (
        <dl className={styles.counts} aria-label={t("counts.title")}>
          {(["reads", "writes", "refused", "outside"] as const).map((k) => (
            <div key={k}>
              <dt>{t(`counts.${k}`)}</dt>
              <dd>{number.format(live[k])}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
