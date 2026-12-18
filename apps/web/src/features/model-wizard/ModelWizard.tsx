import { SPDX_LICENSES } from "@firmlab/pack-schema/sensor-model";
import { type ModelledSensor, SENSOR_CHANNELS } from "@firmlab/sim-core/sensors";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { MODULES } from "@/platform/module-registry";
import { Button } from "@/ui/Button";
import {
  type Analysis,
  analyse,
  csvColumns,
  defaultColumn,
  type License,
  MODEL_KINDS,
  type ModelKind,
  type Problem,
  SCENARIOS_BY_SENSOR,
  type WizardForm,
} from "./analyse";
import { download, validationPng, zipModel } from "./export";
import { saveModel } from "./saved-models";
import { ValidationChart } from "./ValidationChart";
import styles from "./wizard.module.css";

/** Etapa 21.1: the sensor's datasheet tolerances for a model at rest, by magnitude (module.json). */
function restTolerancesOf(sensor: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const tol of MODULES.get(sensor)?.tolerancias_reposo ?? []) for (const m of tol.magnitudes) out[m] = tol.valor;
  return out;
}

/** Now, as ISO 8601 with this computer's offset (2026-12-14T10:30:00-03:00). */
export function isoNow(now: Date = new Date()): string {
  const off = -now.getTimezoneOffset();
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const local = new Date(now.getTime() + off * 60_000).toISOString().slice(0, 19);
  return `${local}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

const isLicense = (v: string): v is License => (SPDX_LICENSES as readonly string[]).includes(v);
const isKind = (v: string): v is ModelKind => (MODEL_KINDS as readonly string[]).includes(v);

/**
 * Etapa 17.6: a model of your own from a capture: upload data.csv, describe it (meta.json),
 * choose the kind, and the browser fits it, validates it on a held-out part and shows the
 * contract's metrics; then keep it in this browser or export it as the contract's delivery.
 */
export function ModelWizard({ sensor }: { readonly sensor: ModelledSensor }) {
  const { t, i18n } = useTranslation("sensors");
  const id = useId();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [kind, setKind] = useState<ModelKind>("ruido-deriva");
  const [scenario, setScenario] = useState(SCENARIOS_BY_SENSOR[sensor][0] ?? "reposo");
  const [scenarioText, setScenarioText] = useState("");
  const [board, setBoard] = useState("");
  const [chip, setChip] = useState("chip-a");
  const [date, setDate] = useState(() => isoNow());
  const [conditions, setConditions] = useState("");
  const [authors, setAuthors] = useState("");
  const [license, setLicense] = useState<License>("CC-BY-4.0");
  const [columns, setColumns] = useState<Readonly<Record<string, string>>>({});
  const [input, setInput] = useState({ column: "", unit: "deg", cyclic: true });
  const [result, setResult] = useState<{ problems: readonly Problem[]; analysis: Analysis | null } | null>(null);
  const [status, setStatus] = useState("");

  const header = csvColumns(csv).filter((c) => c !== "t_s");
  const channels = SENSOR_CHANNELS[sensor].magnitudes;
  const columnOf = (name: string) => columns[name] ?? defaultColumn(name, header);
  const lang = i18n.resolvedLanguage === "es" ? "es" : "en";

  const form = (): WizardForm => ({
    sensor,
    kind,
    scenario: scenario.trim(),
    scenarioText,
    board: board.trim(),
    chip: chip.trim(),
    date: date.trim(),
    conditions,
    authors: authors.split(",").map((a) => a.trim()).filter(Boolean),
    license,
    columns: Object.fromEntries(channels.map((m) => [m.name, columnOf(m.name)])),
    input: { ...input, column: input.column || header[0] || "" },
  });

  const problemText = (p: Problem): string => {
    switch (p.kind) {
      case "private":
        return t("wizard.problem.private", { where: p.where.replace(/^csv:?/, "data.csv "), what: t(`wizard.private.${p.what}`) });
      case "csv":
        return t("wizard.problem.csv", { detail: p.detail });
      case "field":
        return t(`wizard.problem.field.${p.field}`);
      case "issue":
        return p.issue.message[lang];
      case "too-big":
        return t("wizard.problem.tooBig");
      case "no-time":
        return t("wizard.problem.noTime");
      case "too-short":
        return t("wizard.problem.tooShort");
      case "no-magnitude":
        return t("wizard.problem.noMagnitude");
      case "no-input":
        return t("wizard.problem.noInput");
    }
  };

  const analysis = result?.analysis ?? null;

  return (
    <section className={styles.wizard} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t("wizard.title")}</h3>
      <p className={styles.hint}>{t("wizard.intro")}</p>

      <fieldset className={styles.section}>
        <legend>{t("wizard.capture.legend")}</legend>
        <label className={styles.field}>
          <span>{t("wizard.capture.file")}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setFileName(file.name);
              setResult(null);
              setColumns({});
              void file.text().then(setCsv);
            }}
          />
        </label>
        <p className={styles.hint} role="status">
          {csv ? t("wizard.capture.loaded", { name: fileName, columns: header.length + 1, rows: Math.max(0, csv.trim().split(/\r?\n/).length - 1) }) : t("wizard.capture.format")}
        </p>
      </fieldset>

      <fieldset className={styles.section}>
        <legend>{t("wizard.meta.legend")}</legend>
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>{t("wizard.meta.scenario")}</span>
            <input list={`${id}-scenarios`} value={scenario} onChange={(e) => setScenario(e.target.value)} />
            <datalist id={`${id}-scenarios`}>
              {SCENARIOS_BY_SENSOR[sensor].map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          {SCENARIOS_BY_SENSOR[sensor].includes(scenario) ? null : (
            <label className={styles.field}>
              <span>{t("wizard.meta.scenarioText")}</span>
              <input value={scenarioText} onChange={(e) => setScenarioText(e.target.value)} />
            </label>
          )}
          <label className={styles.field}>
            <span>{t("wizard.meta.board")}</span>
            <input value={board} placeholder={t("wizard.meta.boardExample")} onChange={(e) => setBoard(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>{t("wizard.meta.chip")}</span>
            <input value={chip} onChange={(e) => setChip(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>{t("wizard.meta.date")}</span>
            <input value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>{t("wizard.meta.authors")}</span>
            <input value={authors} onChange={(e) => setAuthors(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>{t("wizard.meta.license")}</span>
            <select value={license} onChange={(e) => isLicense(e.target.value) && setLicense(e.target.value)}>
              {SPDX_LICENSES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={styles.field}>
          <span>{t("wizard.meta.conditions")}</span>
          <textarea rows={2} value={conditions} onChange={(e) => setConditions(e.target.value)} />
        </label>
        <p className={styles.hint}>{t("wizard.meta.privacy")}</p>
      </fieldset>

      <fieldset className={styles.section}>
        <legend>{t("wizard.kind.legend")}</legend>
        <div className={styles.kinds} role="radiogroup" aria-label={t("wizard.kind.legend")}>
          {MODEL_KINDS.map((k) => (
            <label key={k} className={styles.check}>
              <input type="radio" name={`${id}-kind`} value={k} checked={kind === k} onChange={(e) => isKind(e.target.value) && setKind(e.target.value)} />
              <span>
                <strong>{t(`type.${k}`)}</strong> · {t(`wizard.kind.${k}`)}
              </span>
            </label>
          ))}
        </div>
        <div className={styles.fields}>
          {channels.map((m) => (
            <label key={m.name} className={styles.field}>
              <span>{t("wizard.kind.column", { name: m.name, unit: m.unit })}</span>
              <select value={columnOf(m.name)} onChange={(e) => setColumns({ ...columns, [m.name]: e.target.value })}>
                <option value="">{t("wizard.kind.none")}</option>
                {header.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {kind === "tabla" ? (
          <div className={styles.fields}>
            <label className={styles.field}>
              <span>{t("wizard.kind.input")}</span>
              <select value={input.column || header[0] || ""} onChange={(e) => setInput({ ...input, column: e.target.value })}>
                {header.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span>{t("wizard.kind.inputUnit")}</span>
              <input value={input.unit} onChange={(e) => setInput({ ...input, unit: e.target.value })} />
            </label>
            <label className={styles.check}>
              <input type="checkbox" checked={input.cyclic} onChange={(e) => setInput({ ...input, cyclic: e.target.checked })} />
              <span>{t("wizard.kind.cyclic")}</span>
            </label>
          </div>
        ) : null}
      </fieldset>

      <div className={styles.actions}>
        <Button
          disabled={!csv}
          onClick={() => {
            setStatus("");
            setResult(analyse(csv, form(), 1, restTolerancesOf(form().sensor)));
          }}
        >
          {t("wizard.fit")}
        </Button>
      </div>

      {result && result.problems.length > 0 ? (
        <div role="alert">
          <p>{t("wizard.problems")}</p>
          <ul className={styles.problems}>
            {result.problems.map((p, i) => (
              <li key={i}>{problemText(p)}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {analysis ? (
        <div className={styles.result}>
          <p className={styles.verdict} data-verdict={analysis.verdict}>
            {t(analysis.rule === "d2" ? "wizard.verdictD2" : analysis.rule === "d2.1" ? "wizard.verdictD21" : "wizard.verdict", { verdict: t(`verdict.${analysis.verdict}`) })}
          </p>
          <p className={styles.hint}>{t("wizard.split", { fit: analysis.split.fit, check: analysis.split.check })}</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption>{t("wizard.metrics.caption")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("wizard.metrics.magnitude")}</th>
                  <th scope="col">{t("wizard.metrics.meanError")}</th>
                  <th scope="col">{t("wizard.metrics.rmse")}</th>
                  <th scope="col">{t("wizard.metrics.sdRatio")}</th>
                  <th scope="col">{t("wizard.metrics.allanRatio")}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(analysis.metrics).map(([name, m]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{m.error_medio}</td>
                    <td>{m.rmse}</td>
                    <td>{m.razon_sd ?? "—"}</td>
                    <td>{m.razon_allan_1s ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ValidationChart chart={analysis.chart} />
          <div className={styles.actions}>
            <Button
              onClick={() => {
                const saved = saveModel({ id: analysis.id, sensor, saved: new Date().toISOString(), verdict: analysis.verdict, files: analysis.files });
                setStatus(saved.csvLeftOut ? t("wizard.savedNoCsv") : t("wizard.saved"));
              }}
            >
              {t("wizard.save")}
            </Button>
            <Button
              onClick={() =>
                void validationPng(analysis.chart, { measured: t("wizard.chart.measured"), model: t("wizard.chart.model") }).then((png) => {
                  download(zipModel(analysis.files, png ? { [`${sensor}/modelos/${analysis.id}/validacion.png`]: png } : {}), `${analysis.id}.zip`, "application/zip");
                  setStatus(t("wizard.exported"));
                })
              }
            >
              {t("wizard.export")}
            </Button>
          </div>
        </div>
      ) : null}
      <p role="status" className={styles.hint}>
        {status}
      </p>
    </section>
  );
}
