import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useModuleText } from "@/features/integration/module-text";
import { hex } from "@/features/chip/logic/sensor-sheets";
import { moduleList } from "@/platform/module-registry";
import { Icon } from "@/ui/Icon";

/** CSS classes the menu hands down, so the group looks like the board groups above it. */
export type MenuClasses = Readonly<Record<string, string>>;

/**
 * The board menu's last group, after the microprocessors: every catalogue sensor, each a link to
 * its card on #/boards/sensors (bus, address, supply and current per mode).
 */
export function SensorMenuGroup({ id, css, onPick }: { id: string; css: MenuClasses; onPick: () => void }) {
  const { t } = useTranslation();
  const { t: tc } = useTranslation("chip");
  const text = useModuleText();
  const sensors = moduleList()
    .filter((m) => m.kind === "sensor")
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!sensors.length) return null;
  return (
    <li role="none">
      <p className={css.group} id={`${id}-sensors`}>
        {t("switcher.groups.sensors")}
      </p>
      <ul role="group" aria-labelledby={`${id}-sensors`} className={css.groupList}>
        {sensors.map((m) => (
          <li key={m.id} role="none">
            <Link role="menuitem" tabIndex={-1} className={css.item} to={`/boards/sensors?sensor=${m.id}`} onClick={onPick}>
              <Icon name="fam-analog" size={18} />
              <span className={css.names}>
                <span className={css.short}>{text.name(m.id)}</span>
                <span className={css.meta}>
                  {tc(`sensors.bus.${m.bus}`, { defaultValue: m.bus })}
                  {m.i2c ? ` · ${hex(m.i2c.default)}` : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
        <li role="none">
          <Link role="menuitem" tabIndex={-1} className={css.item} to="/boards/sensors" onClick={onPick}>
            {t("switcher.sensorsAll")}
          </Link>
        </li>
      </ul>
    </li>
  );
}
