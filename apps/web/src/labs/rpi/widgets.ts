import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// The Raspberry Pi lessons' widget (the labs that run in the browser share it), in its own chunk.
export const rpiWidgets = {
  "pi-run": lazyWidget(() => import("./PiPreview"), "PiPreview"),
} as const satisfies WidgetMap;
