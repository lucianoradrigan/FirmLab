import { useTranslation } from "react-i18next";
import type { ChipAbout, ChipPin } from "@/domain/chip";
import { RichText } from "@/ui/RichText";
import { Marker } from "../ui/Marker";
import { SourceLink } from "../ui/SourceLink";
import styles from "./pins.module.css";
import { pinName } from "../logic/pins";

/**
 * The pins read at reset, with what each one picks, and (Etapa 14.4) how the chip chooses what to
 * boot when no pin decides it, or besides the pins: a fuse, an option bit, a boot ROM's order.
 */
export function StrappingPanel({ pins, boot }: { pins: readonly ChipPin[]; boot?: ChipAbout["boot"] }) {
  const { t } = useTranslation("chip");
  const straps = pins.filter((p) => p.strapping);
  return (
    <>
      {straps.length ? (
        <ul className={styles.straps}>
          {straps.map((p) => (
            <li key={p.gpio}>
              <Marker kind="gotcha" />
              <strong>{pinName(p, (n) => t("pins.pin", { n }))}</strong>
              <span>{p.strapping}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {boot ? (
        <div className={styles.boot}>
          <Marker kind="key" />
          <p>
            <RichText text={boot.text} />
          </p>
          <SourceLink source={boot.source} compact />
        </div>
      ) : null}
    </>
  );
}
