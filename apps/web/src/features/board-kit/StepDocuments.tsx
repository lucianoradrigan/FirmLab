import { useTranslation } from "react-i18next";
import { Button } from "@/ui/Button";
import { kitPath, type KitBoard } from "./draft";
import { CheckField, FileField, SelectField, TextField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

type Doc = NonNullable<KitBoard["documents"]>[number];
const KINDS = ["datasheet", "schematic", "manual", "other"] as const;

/** Datasheets, schematics and manuals: a link, or a file when its licence allows sharing it. */
export function StepDocuments({ draft, setBoard, issues, addFile }: StepProps) {
  const { t } = useTranslation("kit");
  const { own } = issuesOf(issues, "documents");
  const docs = draft.board.documents ?? [];
  const set = (i: number, change: (d: Doc) => Doc) =>
    setBoard((b) => ({ ...b, documents: (b.documents ?? []).map((d, j) => (j === i ? change(d) : d)) }));
  return (
    <div className={styles.stack}>
      <p className={styles.hint}>{t("documents.intro")}</p>
      {docs.map((d, i) => {
        const issue = own.find((x) => x.field.startsWith(`documents.${i}`));
        return (
          <fieldset key={i} className={styles.group}>
            <legend>{d.title || t("documents.untitled")}</legend>
            <div className={styles.row}>
              <TextField label={t("documents.title")} value={d.title} onChange={(title) => set(i, (x) => ({ ...x, title }))} />
              <SelectField label={t("documents.kind")} value={d.kind} options={KINDS.map((k) => ({ value: k, label: t(`documents.kinds.${k}`) }))} onChange={(kind) => set(i, (x) => ({ ...x, kind }))} />
              <TextField label={t("documents.url")} value={d.url ?? ""} placeholder="https://" onChange={(url) => set(i, (x) => (url ? { ...x, url } : { ...x, url: undefined }))} />
              <TextField label={t("documents.license")} value={d.license} onChange={(license) => set(i, (x) => ({ ...x, license }))} />
            </div>
            <CheckField label={t("documents.redistributable")} checked={d.redistributable ?? false} onChange={(redistributable) => set(i, (x) => ({ ...x, redistributable }))} />
            <FileField
              label={t("documents.file")}
              accept=".pdf,.png,.jpg,.jpeg,.svg,.txt,.md"
              current={d.file}
              onFile={(file) => {
                const path = kitPath("docs", file.name);
                addFile(path, file, (b) => ({ ...b, documents: (b.documents ?? []).map((x, j) => (j === i ? { ...x, file: path } : x)) }));
              }}
            />
            {issue ? <p className={styles.error}>{issueText(t, issue)}</p> : null}
            <Button onClick={() => setBoard((b) => ({ ...b, documents: (b.documents ?? []).filter((_, j) => j !== i) }))}>{t("remove")}</Button>
          </fieldset>
        );
      })}
      <Button
        onClick={() =>
          setBoard((b) => ({ ...b, documents: [...(b.documents ?? []), { title: "", kind: "datasheet", license: "", redistributable: false }] }))
        }
      >
        {t("documents.add")}
      </Button>
    </div>
  );
}
