import { useTranslation } from "react-i18next";
import { LIPO_CELLS, type LipoCells } from "@/content/colegio/projects";
import { Icon } from "@/ui/Icon";
import { Switch } from "@/ui/Switch";
import styles from "./Colegio.module.css";
import { KIT, type KitItem, motorLimit } from "./lipo";

/** Línea T, T2c.3: the LiPo variant of a project: the pack, the kit's check with an adult, and the PWM's limit. */
export function LipoPanel(props: {
  readonly cells: LipoCells | null;
  readonly onCells: (c: LipoCells | null) => void;
  readonly have: ReadonlySet<KitItem>;
  readonly onHave: (item: KitItem, on: boolean) => void;
  /** The PWM the program asks for now, over the motor's limit (0…1), or null. */
  readonly over: number | null;
}) {
  const { t, i18n } = useTranslation("colegio");
  const v = (n: number) => n.toLocaleString(i18n.language);
  const { cells } = props;
  const limit = cells === null ? null : motorLimit(cells);
  const duty = limit ? Math.floor(limit.duty * 100) : 100;
  return (
    <section className={styles.lipo} aria-labelledby="lipo-title">
      <h3 id="lipo-title">{t("lipo.title")}</h3>
      <p>{t("lipo.lead")}</p>
      <Switch checked={cells !== null} onChange={(on) => props.onCells(on ? 3 : null)} label={t("lipo.use")} />
      {cells !== null && limit ? (
        <>
          <label className={styles.lipoPack}>
            {t("lipo.pack")}
            <select value={cells} onChange={(e) => props.onCells(Number(e.target.value) as LipoCells)}>
              {LIPO_CELLS.map((n) => (
                <option key={n} value={n}>
                  {t("lipo.cells", { n, nominal: v(motorLimit(n).nominal), full: v(motorLimit(n).full) })}
                </option>
              ))}
            </select>
          </label>
          <fieldset className={styles.lipoKit}>
            <legend>{t("lipo.kitTitle")}</legend>
            {KIT.map((k) => (
              <label key={k}>
                <input type="checkbox" checked={props.have.has(k)} onChange={(e) => props.onHave(k, e.target.checked)} /> {t(`lipo.kit.${k}`)}
              </label>
            ))}
          </fieldset>
          <p>{t(duty < 100 ? "lipo.limit" : "lipo.noLimit", { rated: v(limit.rated), full: v(limit.full), duty })}</p>
          {props.over !== null ? (
            <p role="alert" className={styles.safety}>
              <Icon name="warning" size={18} /> {t("lipo.over", { now: Math.round(props.over * 100), duty })}
            </p>
          ) : null}
          <p className={styles.meta}>{t("lipo.charge")}</p>
        </>
      ) : null}
    </section>
  );
}
