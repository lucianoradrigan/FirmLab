import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button";
import { PINS_HEADER } from "./draft";
import { FileField, NumberField, SelectField, TextField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import { PinPreview } from "./PinPreview";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

const SIDES = ["left", "right", "top", "bottom"] as const;

/** The headers (where they are on the PCB) and pins.csv (one row per physical pin). */
export function StepPins({ draft, setBoard, setDraft, issues, pins }: StepProps) {
  const { t } = useTranslation("kit");
  const { own, at } = issuesOf(issues, "pins");
  const err = (field: string) => {
    const issue = at(field);
    return issue ? issueText(t, issue) : undefined;
  };
  const headers = draft.board.headers;
  type Header = (typeof headers)[number];
  const setHeader = (i: number, change: (h: Header) => Header) =>
    setBoard((b) => ({ ...b, headers: b.headers.map((h, j) => (j === i ? change(h) : h)) }));
  const csvIssues = own.filter((i) => i.line !== undefined || i.field === "pins");

  return (
    <div className={styles.stack}>
      <fieldset className={styles.group}>
        <legend>{t("pins.headers")}</legend>
        <p className={styles.hint}>{t("pins.headersHint")}</p>
        {headers.map((h, i) => (
          <div key={i} className={styles.row}>
            <TextField label={t("pins.headerId")} value={h.id} error={err(`headers.${i}.id`) ?? err(`headers.${i}`)} onChange={(id) => setHeader(i, (x) => ({ ...x, id }))} />
            <SelectField
              label={t("pins.rows")}
              value={String(h.rows) as "1" | "2"}
              options={[
                { value: "1", label: "1" },
                { value: "2", label: "2" },
              ]}
              onChange={(v) => setHeader(i, (x) => ({ ...x, rows: v === "2" ? 2 : 1 }))}
            />
            <NumberField label={t("pins.pitch")} value={h.pitch_mm} error={err(`headers.${i}.pitch_mm`)} onChange={(pitch_mm) => setHeader(i, (x) => ({ ...x, pitch_mm }))} />
            <SelectField
              label={t("pins.side")}
              value={h.side}
              options={SIDES.map((s) => ({ value: s, label: t(`pins.sides.${s}`) }))}
              onChange={(side) => setHeader(i, (x) => ({ ...x, side }))}
            />
            <NumberField label={t("pins.x")} value={h.position.x} onChange={(x) => setHeader(i, (hh) => ({ ...hh, position: { ...hh.position, x } }))} />
            <NumberField label={t("pins.y")} value={h.position.y} onChange={(y) => setHeader(i, (hh) => ({ ...hh, position: { ...hh.position, y } }))} />
            <Button
             
              disabled={headers.length === 1}
              onClick={() => setBoard((b) => ({ ...b, headers: b.headers.filter((_, j) => j !== i) }))}
            >
              {t("remove")}
            </Button>
          </div>
        ))}
        <Button
         
          onClick={() =>
            setBoard((b) => ({
              ...b,
              headers: [...b.headers, { id: `J${b.headers.length + 1}`, rows: 1, pitch_mm: 2.54, side: "right", position: { x: 2.54, y: 2.54 } }],
            }))
          }
        >
          {t("pins.addHeader")}
        </Button>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{t("pins.csv")}</legend>
        <p className={styles.hint}>{t("pins.csvHint", { columns: PINS_HEADER })}</p>
        <FileField
          label={t("pins.upload")}
          accept=".csv,text/csv"
          onFile={(file) => void file.text().then((pinsCsv) => setDraft((d) => ({ ...d, pinsCsv })))}
        />
        <TextField label={t("pins.paste")} multiline value={draft.pinsCsv} onChange={(pinsCsv) => setDraft((d) => ({ ...d, pinsCsv }))} />
        <p>
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(`${PINS_HEADER}\n`)}`}
            download="pins-template.csv"
          >
            {t("pins.template")}
          </a>
        </p>
        {csvIssues.length ? (
          <ul className={styles.issues} aria-label={t("pins.problems")}>
            {csvIssues.map((issue, i) => (
              <li key={i}>{issueText(t, issue)}</li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      <PinPreview draft={draft} pins={pins} />
    </div>
  );
}
