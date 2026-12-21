import { checkUserPart, type UserPartIssue, USER_PART_BUSES } from "@firmlab/pack-schema/user-part";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { MODULES } from "@/platform/module-registry";
import { useUserParts } from "@/platform/user-parts";
import { Button, ButtonRow } from "@/ui/Button";
import { CheckField, SelectField, TextField } from "@/features/board-kit/Fields";
import { addPart, type ServerIssue } from "./api";
import { emptyForm, KINDS, moduleJson, needsFor, type Need, type PartForm, partOf, slug, templateSignals, type UserBus } from "./draft";
import styles from "./part-kit.module.css";
import { PartPreview } from "./PartPreview";

/** The section of the form an issue belongs to (its field's first word). */
const sectionOf = (field: string): string => field.split(/[.[]/)[0] || "part";

/**
 * #/parts/new: a sensor, actuator, display or input of the teacher's own, checked as it is written
 * (the same checks the API runs), previewed on the course's boards, then kept on the course server
 * or downloaded as module.json for packs/components/<id>/.
 */
export function PartWizard() {
  const { t } = useTranslation("part-kit");
  const { t: tp } = useTranslation("parts");
  const navigate = useNavigate();
  const added = useUserParts();
  const [form, setForm] = useState<PartForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<{ reason: string; issues: readonly ServerIssue[] } | null>(null);

  const json = useMemo(() => partOf(form), [form]);
  const taken = useMemo(() => new Set([...MODULES.keys(), ...added.parts.keys()]), [added]);
  const report = useMemo(() => checkUserPart(json, taken), [json, taken]);
  const issues = report.issues;
  const errorOf = (section: string) => {
    const mine = issues.filter((i) => sectionOf(i.field) === section);
    return mine.length ? mine.map((i) => issueText(i)).join(" ") : undefined;
  };
  const set = (patch: Partial<PartForm>) => {
    setRefusal(null);
    setForm((f) => {
      const next = { ...f, ...patch };
      if (patch.name !== undefined && !next.idEdited) next.id = slug(patch.name);
      return next;
    });
  };
  const setSignal = (i: number, patch: Partial<PartForm["signals"][number]>) =>
    set({ signals: form.signals.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  function issueText(issue: UserPartIssue | ServerIssue): string {
    const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
    const need = issue.params?.need;
    return plain(`issues.${issue.code}`, {
      ...issue.params,
      need: typeof need === "string" ? tp(`needs.${need}` as "needs.adc") : need,
      field: plain(`fields.${sectionOf(issue.field)}`, { defaultValue: issue.field }),
      defaultValue: plain("issues.schema", { field: issue.field }),
    });
  }

  const canSave = added.canEdit && added.live && report.part !== null && !saving;
  async function save() {
    if (!report.part) return;
    setSaving(true);
    const result = await addPart(json);
    setSaving(false);
    if (result.ok) void navigate(`/parts/${result.id}`);
    else setRefusal(result);
  }
  function download() {
    const url = URL.createObjectURL(new Blob([moduleJson(json)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "module.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  const busNeeds = needsFor(form.bus);
  return (
    <section className={styles.page} aria-labelledby="part-kit-title">
      <header>
        <h1 id="part-kit-title" className={styles.title}>
          {t("heading")}
        </h1>
        <p>{t("intro")}</p>
        <p className={styles.note}>{t("notSimulated")}</p>
      </header>

      <form className={styles.form} onSubmit={(e) => e.preventDefault()} noValidate>
        <fieldset className={styles.group}>
          <legend>{t("sections.what")}</legend>
          <div className={styles.row}>
            <TextField label={t("fields.name")} hint={t("hints.name")} value={form.name} onChange={(v) => set({ name: v })} error={errorOf("name")} />
            <TextField
              label={t("fields.id")}
              hint={t("hints.id")}
              value={form.id}
              onChange={(v) => set({ id: v, idEdited: true })}
              error={errorOf("id")}
            />
          </div>
          <SelectField
            label={t("fields.kind")}
            value={form.kind}
            options={KINDS.map((k) => ({ value: k, label: tp(`kind.${k}`) }))}
            onChange={(kind) => set({ kind, ...(form.bus === "gpio" ? { signals: templateSignals("gpio", kind) } : {}) })}
            error={errorOf("kind")}
          />
          <TextField label={t("fields.description")} hint={t("hints.description")} multiline value={form.description} onChange={(v) => set({ description: v })} error={errorOf("description")} />
        </fieldset>

        <fieldset className={styles.group}>
          <legend>{t("sections.connection")}</legend>
          <SelectField
            label={t("fields.bus")}
            hint={t("hints.bus")}
            value={form.bus}
            options={USER_PART_BUSES.map((b) => ({ value: b, label: tp(`bus.${b}`) }))}
            onChange={(bus: UserBus) => set({ bus, signals: templateSignals(bus, form.kind) })}
            error={errorOf("bus")}
          />
          <table className={styles.table}>
            <caption>{t("signals.caption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("signals.name")}</th>
                <th scope="col">{t("signals.needs")}</th>
                <th scope="col">{t("signals.note")}</th>
                <th scope="col">
                  <span className={styles.visuallyHidden}>{t("signals.remove")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {form.signals.map((s, i) => (
                <tr key={i}>
                  <td>
                    <input aria-label={t("signals.nameOf", { n: i + 1 })} value={s.name} onChange={(e) => setSignal(i, { name: e.target.value })} />
                  </td>
                  <td>
                    <select aria-label={t("signals.needsOf", { n: i + 1 })} value={s.needs} onChange={(e) => setSignal(i, { needs: e.target.value as Need })}>
                      {(busNeeds.includes(s.needs) ? busNeeds : [s.needs, ...busNeeds]).map((n) => (
                        <option key={n} value={n}>
                          {tp(`needs.${n}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input aria-label={t("signals.noteOf", { n: i + 1 })} value={s.note} onChange={(e) => setSignal(i, { note: e.target.value })} />
                  </td>
                  <td>
                    <Button disabled={form.signals.length <= 1} onClick={() => set({ signals: form.signals.filter((_, j) => j !== i) })}>
                      {t("signals.remove")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ButtonRow>
            <Button onClick={() => set({ signals: [...form.signals, { name: `IO${form.signals.length + 1}`, needs: "gpio-in", note: "" }] })}>{t("signals.add")}</Button>
          </ButtonRow>
          {errorOf("signals") && <p className={styles.error}>{errorOf("signals")}</p>}
          {form.bus === "i2c" && (
            <div className={styles.row}>
              <TextField label={t("fields.addresses")} hint={t("hints.addresses")} placeholder="0x44, 0x45" value={form.addresses} onChange={(v) => set({ addresses: v })} error={errorOf("i2c")} />
              <TextField label={t("fields.defaultAddress")} hint={t("hints.defaultAddress")} value={form.defaultAddress} onChange={(v) => set({ defaultAddress: v })} />
              <TextField label={t("fields.addressSelect")} hint={t("hints.addressSelect")} value={form.addressSelect} onChange={(v) => set({ addressSelect: v })} />
            </div>
          )}
        </fieldset>

        <fieldset className={styles.group}>
          <legend>{t("sections.electrical")}</legend>
          <div className={styles.row}>
            <TextField label={t("fields.supplyMin")} value={form.supplyMin} onChange={(v) => set({ supplyMin: v })} error={errorOf("supply")} />
            <TextField label={t("fields.supplyMax")} value={form.supplyMax} onChange={(v) => set({ supplyMax: v })} />
            <TextField label={t("fields.drives")} hint={t("hints.drives")} value={form.drives} onChange={(v) => set({ drives: v })} error={errorOf("drives")} />
          </div>
          <TextField label={t("fields.safety")} hint={t("hints.safety")} multiline value={form.safety} onChange={(v) => set({ safety: v })} error={errorOf("safety")} />
        </fieldset>

        <fieldset className={styles.group}>
          <legend>{t("sections.datasheet")}</legend>
          <CheckField label={t("fields.generic")} checked={form.generic} onChange={(generic) => set({ generic })} />
          <div className={styles.row}>
            <TextField label={t("fields.sheetTitle")} value={form.sheetTitle} onChange={(v) => set({ sheetTitle: v })} error={errorOf("datasheet")} />
            <TextField label={t("fields.sheetUrl")} placeholder="https://" value={form.sheetUrl} onChange={(v) => set({ sheetUrl: v })} />
          </div>
          <div className={styles.row}>
            <TextField label={t("fields.citeWhat")} hint={t("hints.citeWhat")} value={form.citeWhat} onChange={(v) => set({ citeWhat: v })} />
            <TextField label={t("fields.citeWhere")} hint={t("hints.citeWhere")} value={form.citeWhere} onChange={(v) => set({ citeWhere: v })} />
          </div>
        </fieldset>
      </form>

      <section className={styles.group} aria-labelledby="part-kit-preview">
        <h2 id="part-kit-preview">{t("preview.title")}</h2>
        {report.part ? <PartPreview part={report.part} /> : <p>{t("preview.waiting")}</p>}
      </section>

      <section className={styles.group} aria-labelledby="part-kit-review" aria-live="polite">
        <h2 id="part-kit-review">{issues.length ? t("review.problems", { count: issues.length }) : t("review.ready")}</h2>
        {issues.length > 0 && (
          <ul className={styles.issues}>
            {issues.map((issue, i) => (
              <li key={i}>{issueText(issue)}</li>
            ))}
          </ul>
        )}
        {refusal && (
          <div className={styles.refusal} role="alert">
            <p>{t(`refusal.${refusal.reason}` as "refusal.offline", { defaultValue: t("refusal.failed") })}</p>
            <ul className={styles.issues}>
              {refusal.issues.map((issue, i) => (
                <li key={i}>{issueText(issue)}</li>
              ))}
            </ul>
          </div>
        )}
        <ButtonRow>
          <Button disabled={!canSave} onClick={() => void save()}>
            {saving ? t("review.saving") : t("review.save")}
          </Button>
          <Button disabled={report.part === null} onClick={download}>
            {t("review.download")}
          </Button>
          <Link to="/parts">{t("review.cancel")}</Link>
        </ButtonRow>
        <p className={styles.note}>{added.canEdit && added.live ? t("review.saveHint") : added.live ? t("review.readOnly") : t("review.offline")}</p>
        <p className={styles.note}>{t("review.downloadHint", { id: form.id || "<id>" })}</p>
      </section>
    </section>
  );
}
