import type { PinState } from "@embedded-ia/sim-core";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { brightness, comparePins } from "@/domain/emulator/pins";
import styles from "./emulator.module.css";

/** Every pin the firmware drives, as a lamp and its value: what a logic probe would show. */
export function PinReadout({ pins }: { readonly pins: ReadonlyMap<string, PinState> }) {
  const { t } = useTranslation("emulator");
  const names = [...pins.keys()].sort(comparePins);

  const describe = (state: PinState): string => {
    switch (state.kind) {
      case "digital":
        return state.level ? t("pins.high") : t("pins.low");
      case "pwm":
        return t("pins.pwm", { hz: state.hz, duty: Math.round(state.duty * 1000) / 10 });
      case "rgb":
        return t("pins.rgb", { r: state.r, g: state.g, b: state.b });
      case "analog":
        return t("pins.analog", { volts: state.volts.toFixed(2) });
    }
  };

  return (
    <section className={styles.pins} aria-label={t("pins.title")}>
      <h4 className={styles.subhead}>{t("pins.title")}</h4>
      {names.length === 0 ? (
        <p className={styles.muted}>{t("pins.none")}</p>
      ) : (
        <ul>
          {names.map((name) => {
            const state = pins.get(name);
            if (!state) return null;
            // The lamp's colour is data (an RGB LED's colour), its brightness the pin's value.
            const lamp = {
              "--lit": brightness(state).toFixed(3),
              ...(state.kind === "rgb" ? { "--lamp": `rgb(${state.r} ${state.g} ${state.b})` } : {}),
            } as CSSProperties;
            return (
              <li key={name}>
                <span className={styles.lamp} style={lamp} aria-hidden="true" />
                <span className={styles.pinName}>{/^\d+$/.test(name) ? t("pins.gpio", { pin: name }) : name}</span>
                <span className={styles.mono}>{describe(state)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
