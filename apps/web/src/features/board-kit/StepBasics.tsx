import { useTranslation } from "react-i18next";
import { MCUS } from "@/platform/mcu-registry";
import { slug } from "./draft";
import { TextField, SelectField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

/** Name, maker, revision, base MCU, kind of board and the licence of the kit's own files. */
export function StepBasics({ draft, setBoard, issues }: StepProps) {
  const { t } = useTranslation("kit");
  const { at } = issuesOf(issues, "basics");
  const err = (field: string) => {
    const issue = at(field);
    return issue ? issueText(t, issue) : undefined;
  };
  const b = draft.board;
  return (
    <div className={styles.grid}>
      <TextField
        label={t("basics.name")}
        value={b.name}
        error={err("name")}
        onChange={(name) => setBoard((x) => ({ ...x, name, id: x.id === slug(x.name) ? slug(name) : x.id }))}
      />
      <TextField label={t("basics.id")} hint={t("basics.idHint")} value={b.id} error={err("id")} onChange={(id) => setBoard((x) => ({ ...x, id }))} />
      <TextField label={t("basics.vendor")} value={b.vendor} error={err("vendor")} onChange={(vendor) => setBoard((x) => ({ ...x, vendor }))} />
      <TextField label={t("basics.revision")} value={b.revision} error={err("revision")} onChange={(revision) => setBoard((x) => ({ ...x, revision }))} />
      <SelectField
        label={t("basics.mcu")}
        hint={t("basics.mcuHint")}
        value={b.mcu}
        error={err("mcu")}
        options={[...MCUS.values()].map((m) => ({ value: m.id, label: `${m.name} · ${m.vendor}` }))}
        onChange={(mcu) => setBoard((x) => ({ ...x, mcu }))}
      />
      <SelectField
        label={t("basics.type")}
        value={b.type}
        options={[
          { value: "devboard", label: t("basics.devboard") },
          { value: "custom", label: t("basics.custom") },
        ]}
        onChange={(type) => setBoard((x) => ({ ...x, type }))}
      />
      <div className={styles.wide}>
        <TextField
          label={t("basics.description")}
          multiline
          value={b.description}
          error={err("description")}
          onChange={(description) => setBoard((x) => ({ ...x, description }))}
        />
      </div>
      <TextField label={t("basics.license")} hint={t("basics.licenseHint")} value={b.license} error={err("license")} onChange={(license) => setBoard((x) => ({ ...x, license }))} />
      <TextField
        label={t("basics.authors")}
        hint={t("basics.authorsHint")}
        value={(b.authors ?? []).join(", ")}
        error={err("authors") ?? err("authors.0")}
        onChange={(v) => {
          const authors = v.split(",").map((a) => a.trim()).filter(Boolean);
          setBoard((x) => {
            const { authors: _, ...rest } = x;
            return authors.length ? { ...rest, authors } : rest;
          });
        }}
      />
    </div>
  );
}
