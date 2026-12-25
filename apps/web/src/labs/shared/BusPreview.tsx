import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import type { WidgetProps } from "@/widgets/types";
import { CanLab } from "./CanLab";
import { Rs485Lab } from "./Rs485Lab";

/** Línea T, T3.9: the industrial buses. The rules are a teaching model and the page says so; C3.11 adds, for CAN,
 * STA-07 on the NUCLEO's two controllers in Renode. */
export function BusPreview({ lesson }: WidgetProps) {
  const { t } = useTranslation("labs-shared");
  if (lesson.id !== "BUS-02") return <Rs485Lab />;
  return (
    <>
      <h4>{t("can.program.rules")}</h4>
      <CanLab />
      <h4>{t("can.program.title")}</h4>
      <p>{t("can.program.note")}</p>
      {/* Its own boundary: the emulator's strings load later and must not hide the simulator above. */}
      <Suspense fallback={null}>
        <LazyEmulatorPanel board="nucleo-g474re" lab="STA-07" />
      </Suspense>
    </>
  );
}
