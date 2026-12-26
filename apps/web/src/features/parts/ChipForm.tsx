import type { ChipForm, ChipNeed } from "@firmlab/pack-schema/module";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { farads } from "@/domain/forms";
import type { Part } from "@/domain/integration";
import styles from "./ChipForm.module.css";

// Línea P, P1: a part as its module or as the bare chip. The module already carries what the chip
// needs around it; here each of those things is said, with the data sheet's page, and in a project
// the student can take one out and see what the checks say.

export type Form = "breakout" | "chip";

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

export function FormPicker({ chip, value, onChange }: { readonly chip: ChipForm; readonly value: Form; readonly onChange: (form: Form) => void }) {
  const { t } = useTranslation("parts");
  const id = useId();
  return (
    <fieldset className={styles.picker}>
      <legend>{t("chip.form")}</legend>
      {(["breakout", "chip"] as const).map((form) => (
        <label key={form}>
          <input type="radio" name={id} checked={value === form} onChange={() => onChange(form)} />
          {form === "chip" ? t("chip.chip", { package: chip.package }) : t("chip.breakout")}
        </label>
      ))}
    </fieldset>
  );
}

/** What the chip needs around it; with `onOmit`, each thing can be taken out and put back. */
export function ChipNeeds({ chip, address, omit = [], onOmit }: {
  readonly chip: ChipForm;
  readonly address?: number;
  readonly omit?: readonly string[];
  readonly onOmit?: (omit: string[]) => void;
}) {
  const { t, i18n } = useTranslation("parts");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const number = new Intl.NumberFormat(i18n.language);
  const name = (num: string) => chip.pins.find((p) => p.num === num)?.name ?? num;
  const say = (n: ChipNeed): string => {
    switch (n.kind) {
      case "decoupling":
      case "capacitor":
        return t(`chip.need.${n.kind}`, { value: farads(n.value, number.format), pin: name(n.pin) });
      case "tie":
        return `${t(`chip.need.tie.${n.to}`, { pin: name(n.pin) })} ${n.why[lang]}.`;
      case "address": {
        const strap = n.straps.find((s) => s.address === address) ?? n.straps[0];
        const to = strap?.to === "gnd" ? "GND" : strap?.to === "io" ? t("chip.supply") : (strap?.to ?? "");
        return t("chip.need.address", { pin: name(n.pin), to, address: hex(strap?.address ?? 0) });
      }
      case "pullup":
        return t("chip.need.pullup", { pin: name(n.pin), ohms: number.format(n.ohms / 1000) });
      case "i2c-pullups":
        return t("chip.need.bus", { ohms: number.format(n.ohms / 1000) });
      case "regulator":
        return t("chip.need.regulator", { pin: name(n.pin), volts: number.format(n.volts), mpn: n.mpn, value: farads(n.capacitor, number.format) });
    }
  };
  return (
    <div className={styles.around}>
      <h4>{t("chip.around")}</h4>
      {onOmit ? <p>{t("chip.takeOut")}</p> : null}
      <ul>
        {chip.needs.map((n) => (
          <li key={n.id}>
            {/* The bus's pull-ups are one pair per board: the project has its own switch for them. */}
            {onOmit && n.kind !== "i2c-pullups" ? (
              <label>
                <input type="checkbox" checked={!omit.includes(n.id)} onChange={(e) => onOmit(e.target.checked ? omit.filter((o) => o !== n.id) : [...omit, n.id])} />
                <span>{say(n)}</span>
              </label>
            ) : (
              <span>{say(n)}</span>
            )}
            <small>{n.where}</small>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        {t("chip.footprint")} <code>{chip.footprint}</code>
        {chip.symbol ? (
          <>
            {" · "}
            {t("chip.symbol")} <code>{chip.symbol}</code>
          </>
        ) : null}
      </p>
      {chip.note ? <p className={styles.note}>{chip.note[lang]}</p> : null}
      <p className={styles.note}>{t("chip.same")}</p>
    </div>
  );
}

/** A project's part: its form, and what the chip has around it. */
export function PartForm({ chip, part, address, onChange }: { readonly chip: ChipForm; readonly part: Part; readonly address?: number; readonly onChange: (options: NonNullable<Part["options"]>) => void }) {
  const form = part.options?.form ?? "breakout";
  return (
    <>
      <FormPicker chip={chip} value={form} onChange={(next) => onChange({ ...part.options, form: next })} />
      {form === "chip" ? <ChipNeeds chip={chip} address={address} omit={part.options?.omit} onOmit={(omit) => onChange({ ...part.options, omit })} /> : null}
    </>
  );
}
