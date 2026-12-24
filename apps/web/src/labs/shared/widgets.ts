import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// Línea T, T6: previews that serve labs of more than one track.
export const sharedWidgets = {
  "project-run": lazyWidget(() => import("./ProjectPreview"), "ProjectPreview"),
  "radio-lab": lazyWidget(() => import("./RadioPreview"), "RadioPreview"),
  "bus-lab": lazyWidget(() => import("./BusPreview"), "BusPreview"),
} as const satisfies WidgetMap;
