import type { WidgetProps } from "@/widgets/types";
import { CanLab } from "./CanLab";
import { Rs485Lab } from "./Rs485Lab";

/** Línea T, T3.9: the industrial buses. There is no emulator behind them, and the page says so. */
export function BusPreview({ lesson }: WidgetProps) {
  return lesson.id === "BUS-02" ? <CanLab /> : <Rs485Lab />;
}
