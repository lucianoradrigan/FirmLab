import type { BootRun } from "@firmlab/sim-core/circuit";
import { useTranslation } from "react-i18next";
import { useNumber } from "@/features/chip/hooks/use-format";
import { LineChart } from "@/ui/charts";
import { Icon } from "@/ui/Icon";
import styles from "./Circuits.module.css";

/** P4.4: the supply, EN and GPIO0 as the board starts, and what the chip decides. */
export function BootChart({ run }: { readonly run: BootRun }) {
  const { t } = useTranslation("circuits");
  const num = useNumber();
  const line = (key: "vdd" | "en" | "gpio0" | "gpio46") => run.samples.map((s) => [s.t * 1000, s[key]] as const);
  const volts = (v: number) => `${num(v, 2)} V`;
  return (
    <div className={styles.boot}>
      <ul className={styles.starts} aria-live="polite">
        {run.starts.length === 0 ? (
          <li data-level="error">
            <Icon name="close" size={18} /> {t("minimal.boot.never")}
          </li>
        ) : (
          run.starts.map((s) => (
            <li key={s.t} data-level={s.mode === "undefined" ? "error" : s.mode === "spi" ? "ok" : "info"}>
              <Icon name={s.mode === "spi" ? "play" : s.mode === "download" ? "terminal" : "warning"} size={18} />
              <span>
                <strong>{t("minimal.boot.at", { ms: num(s.t * 1000, 1) })}</strong> {t(`minimal.boot.modes.${s.mode}`)}
                <small>{t("minimal.boot.straps", { gpio0: volts(s.gpio0), gpio46: volts(s.gpio46) })}</small>
              </span>
            </li>
          ))
        )}
      </ul>
      <LineChart
        caption={t("minimal.boot.chart")}
        x={{ label: t("minimal.boot.time"), format: (v) => num(v, 1) }}
        y={{ label: "V", format: (v) => num(v, 2), min: 0, max: 4 }}
        series={[
          { id: "vdd", label: "VDD", points: line("vdd") },
          { id: "en", label: "EN", points: line("en") },
          { id: "gpio0", label: "GPIO0", points: line("gpio0") },
          { id: "gpio46", label: "GPIO46", points: line("gpio46") },
        ]}
        limits={[{ value: 0.75 * 3.3, label: t("minimal.boot.high") }]}
        marks={run.starts.map((s) => ({ x: s.t * 1000, label: t("minimal.boot.release") }))}
        playable
      />
    </div>
  );
}
