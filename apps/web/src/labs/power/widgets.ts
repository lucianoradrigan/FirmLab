import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// Línea P, P6: the module and power labs. Their preview is the systems labs' one, with a cell and its
// charger as the plant; their panels are the views of #/circuits/power.
export const powerWidgets = {
  "power-run": lazyWidget(() => import("./PowerPreview"), "PowerPreview"),
  "power-view": lazyWidget(() => import("./PowerView"), "PowerView"),
} as const satisfies WidgetMap;
