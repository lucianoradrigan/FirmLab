import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import styles from "./scenes.module.css";

interface LayerStepperProps {
  captions: readonly string[];
  layer: number;
  onStep: (layer: number) => void;
  /** Etapa 15.6: the player's play / pause (from the last layer, play starts again). */
  playing?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
}

/** Play or pause, previous, a dot per layer, next: the descent's own controls. */
export function LayerStepper({ captions, layer, onStep, playing, onPlay, onPause }: LayerStepperProps) {
  const { t } = useTranslation("chip");
  const last = captions.length - 1;
  return (
    <nav className={styles.stepper} aria-label={t("scenes.descent.stepper")}>
      {onPlay && onPause ? (
        <button
          type="button"
          className={styles.play}
          aria-pressed={playing ?? false}
          onClick={playing ? onPause : onPlay}
        >
          <Icon name={playing ? "pause" : layer >= last ? "replay" : "play"} size={16} />
          <span>{t(playing ? "scenes.descent.pause" : layer >= last ? "scenes.descent.replay" : "scenes.descent.play")}</span>
        </button>
      ) : null}
      <button
        type="button"
        disabled={layer <= 0}
        onClick={() => onStep(layer - 1)}
        aria-label={t("scenes.descent.prev")}
      >
        <Icon name="back" size={16} />
      </button>
      <ol className={styles.dots}>
        {captions.map((caption, i) => (
          <li key={caption}>
            <button
              type="button"
              aria-current={i === layer ? "step" : undefined}
              aria-label={t("scenes.descent.layer", { n: i + 1, count: captions.length, caption })}
              onClick={() => onStep(i)}
            />
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={layer >= last}
        onClick={() => onStep(layer + 1)}
        aria-label={t("scenes.descent.next")}
      >
        <Icon name="arrow" size={16} />
      </button>
    </nav>
  );
}
