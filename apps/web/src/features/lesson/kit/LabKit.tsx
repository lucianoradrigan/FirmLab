import type { LabKit as Kit } from "@firmlab/pack-schema/lab-kit";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { evidenceLines, faulty, type KitLang, parseCsv, points, reportTemplate, RUBRIC_POINTS } from "@/domain/lab-kit";
import { zipFiles } from "@/features/board-kit/draft";
import { useTeacherMode } from "@/features/colegio/teacher";
import { download } from "@/features/integration/views/download";
import { hasIdf, loadIdf, loadKit, loadKitSource } from "@/platform/lab-kits";
import { LineChart } from "@/ui/charts";
import { Icon } from "@/ui/Icon";
import { ScrollBox } from "@/ui/ScrollBox";
import { Switch } from "@/ui/Switch";
import styles from "./LabKit.module.css";

/** Línea P, P6: what a lab gives besides its steps: questions, data, a fault to find, report, rubric and teacher's notes. */
export function LabKit({ id, title }: { readonly id: string; readonly title: string }) {
  const { t, i18n } = useTranslation("lesson");
  const lang: KitLang = i18n.language.startsWith("es") ? "es" : "en";
  const mode = useTeacherMode();
  const { data, isError } = useQuery({ queryKey: ["lab-kit", id], queryFn: () => loadKit(id), staleTime: Number.POSITIVE_INFINITY });
  if (isError) return <p role="alert">{t("kit.error")}</p>;
  if (!data) return null;
  const { kit, csv, evidence } = data;
  const answers = mode.on;
  return (
    <div className={styles.kit}>
      {kit.review === "pending" ? (
        <p role="note" className={styles.review}>
          <Icon name="info" size={16} /> {t("kit.pending")}
        </p>
      ) : null}

      <Part title={t("kit.before.title")} lead={t("kit.before.lead")}>
        <ol className={styles.list}>
          {kit.questions.map((q) => (
            <li key={q.ask.en}>
              {q.ask[lang]}
              {answers ? <Answer>{q.answer[lang]}</Answer> : null}
            </li>
          ))}
        </ol>
      </Part>

      {kit.materials.length || hasIdf(id) ? (
        <Part title={t(kit.materials.length ? "kit.materials.title" : "kit.idf.title")} lead={kit.materials.length ? undefined : t("kit.idf.lead")}>
          {kit.materials.length ? (
            <ul className={styles.list}>
              {kit.materials.map((m) => (
                <li key={m.en}>{m[lang]}</li>
              ))}
            </ul>
          ) : (
            <Save label={t("kit.idf.save")} make={async () => download(`${id}-esp-idf.zip`, zipFiles(bytes(await loadIdf(id))).slice(), "application/zip")} />
          )}
        </Part>
      ) : null}

      <Part title={t("kit.data.title")} lead={kit.data.how[lang]}>
        <KitData kit={kit} csv={csv} lang={lang} />
        <p className={styles.ask}>{kit.data.ask[lang]}</p>
        {answers ? <Answer>{kit.data.answer[lang]}</Answer> : null}
        <Save label={t("kit.data.save")} note={t("kit.data.format")} make={() => download(`${id}.csv`, csv, "text/csv")} />
      </Part>

      <Part title={t("kit.fault.title")} lead={t("kit.fault.lead")}>
        <p className={styles.ask}>{kit.fault.symptom[lang]}</p>
        <ScrollBox label={t("kit.fault.evidence")}>
          <pre className={styles.monitor} dir="ltr">
            {evidenceLines(evidence, lang).map((line, i) => (
              // A line may repeat: its place in the text is its identity.
              <span key={i} data-note={line.note || undefined}>
                {line.note ? `▸ ${line.text}` : line.text}
                {"\n"}
              </span>
            ))}
          </pre>
        </ScrollBox>
        <Clues key={id} clues={kit.fault.clues.map((c) => c[lang])} />
        {answers ? (
          <Answer>
            {kit.fault.cause[lang]} <strong>{t("kit.fault.fix")}</strong> {kit.fault.fix[lang]} <code>{kit.fault.file}</code>
          </Answer>
        ) : null}
        <Save
          label={t("kit.fault.save")}
          note={t("kit.fault.how", { file: kit.fault.file.split("/").at(-1) })}
          make={async () => download(faultName(kit), faulty(await loadKitSource(kit.fault.file), kit.fault), "text/plain")}
        />
      </Part>

      <Part title={t("kit.report.title")} lead={t("kit.report.lead")}>
        <Save label={t("kit.report.save")} make={() => download(`${id}-${t("kit.report.file")}.md`, reportTemplate(kit, title, lang, t("kit.report.words", { returnObjects: true })), "text/markdown")} />
        <Rubric kit={kit} lang={lang} />
      </Part>

      <Part title={t("kit.teacher.title")} lead={t(mode.kind === "login" ? "kit.teacher.login" : "kit.teacher.lead")}>
        {mode.kind === "switch" ? <Switch checked={mode.on} onChange={mode.set} label={t("kit.teacher.switch")} /> : null}
        {answers ? (
          <>
            <p>{t("kit.teacher.minutes", { from: kit.teacher.minutes[0], to: kit.teacher.minutes[1] })}</p>
            <h5>{t("kit.teacher.mistakes")}</h5>
            <ul className={styles.list}>
              {kit.teacher.mistakes.map((m) => (
                <li key={m.en}>{m[lang]}</li>
              ))}
            </ul>
          </>
        ) : null}
      </Part>
    </div>
  );
}

const bytes = (files: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(files).map(([path, text]) => [path, new TextEncoder().encode(text)]));
/** main.cpp and main.c are every lab's: their copies carry the lab's name. A block's file keeps its own, to replace the good one. */
const faultName = (kit: Kit) => {
  const name = kit.fault.file.split("/").at(-1) ?? "main.cpp";
  return name.startsWith("main.") ? `${kit.id}-${name}` : name;
};

function Part({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles.part} aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {lead ? <p className={styles.lead}>{lead}</p> : null}
      {children}
    </section>
  );
}

function Answer({ children }: { children: ReactNode }) {
  const { t } = useTranslation("lesson");
  return (
    <p className={styles.answer}>
      <strong>{t("kit.answer")}</strong> {children}
    </p>
  );
}

function Save({ label, note, make }: { label: string; note?: string; make: () => void | Promise<void> }) {
  const { t } = useTranslation("lesson");
  const [failed, setFailed] = useState(false);
  return (
    <div className={styles.save}>
      <button
        type="button"
        onClick={() => {
          setFailed(false);
          void Promise.resolve()
            .then(make)
            .catch(() => setFailed(true));
        }}
      >
        <Icon name="download" size={16} /> {label}
      </button>
      {note ? <small>{note}</small> : null}
      {failed ? <small role="alert">{t("kit.error")}</small> : null}
    </div>
  );
}

function Clues({ clues }: { clues: readonly string[] }) {
  const { t } = useTranslation("lesson");
  const [shown, setShown] = useState(0);
  return (
    <div className={styles.clues}>
      <ol className={styles.list} aria-live="polite">
        {clues.slice(0, shown).map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      {shown < clues.length ? (
        <button type="button" onClick={() => setShown(shown + 1)}>
          <Icon name="bulb" size={16} /> {t("kit.fault.clue", { number: shown + 1, total: clues.length })}
        </button>
      ) : null}
    </div>
  );
}

function KitData({ kit, csv, lang }: { kit: Kit; csv: string; lang: KitLang }) {
  const { t } = useTranslation("lesson");
  const table = parseCsv(csv);
  const { columns, x, y, limits } = kit.data;
  const numbers = new Intl.NumberFormat(lang, { maximumFractionDigits: 3, useGrouping: false });
  const format = (v: number) => numbers.format(v);
  const column = (id: string) => columns.find((c) => c.id === id);
  const named = (id: string) => {
    const c = column(id);
    return c ? `${c.label[lang]}${c.unit ? ` (${c.unit})` : ""}` : id;
  };
  if (!y.length)
    return (
      <ScrollBox label={t("kit.data.title")}>
        <div className={styles.long}>
        <table className={styles.table}>
          <thead>
            <tr>
              {table.head.map((h) => (
                <th key={h} scope="col">
                  {named(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={table.head[j]}>{typeof v === "number" ? format(v) : v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </ScrollBox>
    );
  return (
    <LineChart
      caption={t("kit.data.caption", { id: kit.id, x: named(x) })}
      x={{ label: column(x)?.unit || named(x), format }}
      y={{ label: column(y[0] ?? "")?.unit ?? "", format }}
      series={y.map((id) => ({ id, label: column(id)?.label[lang] ?? id, points: points(table, x, id) }))}
      {...(limits ? { limits: limits.map((l) => ({ value: l.value, label: l.label[lang], bad: true })) } : {})}
    />
  );
}

function Rubric({ kit, lang }: { kit: Kit; lang: KitLang }) {
  const { t } = useTranslation("lesson");
  const own = kit.rubric.map((r) => ({ name: r.name[lang], levels: [r.full[lang], r.partial[lang], t("kit.rubric.missing")] }));
  const shared = (["diagnosis", "report"] as const).map((k) => ({ name: t(`kit.rubric.${k}.name`), levels: [t(`kit.rubric.${k}.full`), t(`kit.rubric.${k}.partial`), t(`kit.rubric.${k}.start`)] }));
  return (
    <ScrollBox label={t("kit.rubric.title")}>
      <table className={styles.table}>
        <caption>{t("kit.rubric.title")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("kit.rubric.criterion")}</th>
            {RUBRIC_POINTS.map((p) => (
              <th key={p} scope="col">
                {t("kit.rubric.points", { count: p })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...own, ...shared].map((r) => (
            <tr key={r.name}>
              <th scope="row">{r.name}</th>
              {r.levels.map((l) => (
                <td key={l}>{l}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}
