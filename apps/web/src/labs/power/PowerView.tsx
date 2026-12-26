import { type ComponentType, useState } from "react";
import { bootOf, type Press, RECOMMENDED } from "@/domain/circuit/minimal";
import type { BlockId } from "@/domain/power/blocks";
import { BootChart } from "@/features/circuits/BootChart";
import { AdcLab, BalanceLabView, ChargeLab, FastLab, LinearLab } from "@/features/circuits/power/labs-charge";
import { NodeLab, ProtectLab, QiLabView } from "@/features/circuits/power/labs-use";
import { useLab } from "@/features/circuits/power/parts";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import type { WidgetProps } from "@/widgets/types";
import styles from "./PowerView.module.css";

const VIEWS: Readonly<Record<BlockId, ComponentType>> = { adc: AdcLab, charge: ChargeLab, linear: LinearLab, fast: FastLab, balance: BalanceLabView, protect: ProtectLab, qi: QiLabView, node: NodeLab };
const PRESSES = ["nothing", "boot", "bootReset"] as const;

/** A lab's panel: the same calculation and curve as its page in #/circuits/power, or the board's start. */
export function PowerView({ panel }: WidgetProps) {
  const { t } = useLab();
  const which = panel?.flows?.[0] ?? "";
  if (which === "boot") return <Boot />;
  const View = VIEWS[which as BlockId];
  if (!View) return null;
  return (
    <div className={styles.view}>
      <View />
      <p className={styles.note}>{t(`power.${which}.model`)}</p>
    </div>
  );
}

function Boot() {
  const { t } = useLab();
  const [press, setPress] = useState<Press>("nothing");
  return (
    <div className={styles.view}>
      <ChoiceGroup label={t("minimal.boot.press")} choices={PRESSES.map((k) => ({ key: k, label: t(`minimal.boot.presses.${k}`) }))} value={press} onChange={setPress} />
      <BootChart run={bootOf(RECOMMENDED, press)} />
      <p className={styles.note}>{t("minimal.boot.ideal")}</p>
    </div>
  );
}
