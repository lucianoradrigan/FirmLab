import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// The Arduino Uno lessons' widget (all five labs share it), in its own chunk.
export const arduinoWidgets = {
  "uno-run": lazyWidget(() => import("./UnoPreview"), "UnoPreview"),
  // Etapa 23.6: the project labs OBJ-01…06, with their parts live next to the emulated Uno.
  "uno-parts": lazyWidget(() => import("./UnoPartsPreview"), "UnoPartsPreview"),
} as const satisfies WidgetMap;
