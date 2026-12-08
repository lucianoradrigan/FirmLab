import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { onThemeChange, resolvedTheme, themeEpoch, themeStore, useTheme } from "@/lib/theme";
import { Icon } from "@/ui/Icon";
import styles from "./ThemeToggle.module.css";

/**
 * The top bar's light/dark button: one click pins the other theme (Settings keeps "Auto", which
 * follows the OS). It shows the theme you would switch to.
 */
export function ThemeToggle() {
  const { t } = useTranslation();
  const choice = useTheme();
  // Re-render when the OS flips dark mode under "system".
  useSyncExternalStore(onThemeChange, themeEpoch, themeEpoch);
  const now = resolvedTheme(choice);
  const next = now === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={t(`theme.switchTo.${next}`)}
      title={t(`theme.switchTo.${next}`)}
      onClick={() => themeStore.set(next)}
    >
      <Icon name={next === "light" ? "sun" : "moon"} size={18} />
    </button>
  );
}
