import { useTranslation } from "react-i18next";
import type { PowerMode } from "@/domain/chip";
import { Ladder } from "@/ui/charts";
import { RichText } from "@/ui/RichText";
import { gainOver } from "../logic/numbers";
import { useNumber } from "../hooks/use-format";
import { Marker } from "../ui/Marker";
import { SourceLink } from "../ui/SourceLink";
import styles from "./inside.module.css";

type Measured = PowerMode & { readonly currentMa: NonNullable<PowerMode["currentMa"]> };
const measured = (m: PowerMode): m is Measured => m.currentMa !== undefined;

/**
 * Power modes as a ladder on a log axis, with what each keeps on and the gain of the last rung.
 * A mode no public document puts a figure on (Etapa 14.4) is listed under the ladder, cited, and
 * says so: it is never drawn with an invented current.
 */
export function PowerSection({ modes }: { modes: readonly PowerMode[] }) {
  const { t } = useTranslation("chip");
  const num = useNumber();
  const rungs = modes.filter(measured);
  const unmeasured = modes.filter((m) => !measured(m));
  const first = rungs[0];
  const last = rungs.at(-1);
  const gain = first && last ? gainOver(first.currentMa.typ, last.currentMa.typ) : 0;
  return (
    <>
      {first && last && gain > 1 ? (
        <p className={styles.gain}>
          <Marker kind="key" />
          {t("inside.power.gain", { last: last.name, first: first.name, gain: num(gain, 0) })}
        </p>
      ) : null}
      {rungs.length ? (
        <Ladder
          caption={t("inside.power.caption")}
          rungs={rungs.map((m) => ({ id: m.id, label: m.name, value: m.currentMa.typ, items: m.keepsOn }))}
          unit="mA"
          color="--fam-radio"
          format={(v) => num(v)}
        />
      ) : null}
      {unmeasured.length ? (
        <ul className={styles.notes}>
          {unmeasured.map((m) => (
            <li key={m.id}>
              <strong>{m.name}</strong>
              <p>{t("inside.power.unpublished")}</p>
              {m.note ? (
                <p>
                  <RichText text={m.note} />
                </p>
              ) : null}
              <SourceLink source={m.source} compact />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
