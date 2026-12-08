import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// The Arduino Uno lessons' widget (all five labs share it), in its own chunk.
export const arduinoWidgets = {
  "uno-run": lazyWidget(() => import("./UnoPreview"), "UnoPreview"),
} as const satisfies WidgetMap;
