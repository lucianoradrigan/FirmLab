import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// The Sensors track's widget (Etapa 17.5): the block's driver run as WebAssembly, in its own chunk.
export const sensorsWidgets = {
  // C3.5: the same panel for a lab that runs as the whole firmware, in QEMU
  "driver-qemu": lazyWidget(() => import("./DriverPreview"), "DriverPreview"),
  "driver-wasm": lazyWidget(() => import("./DriverPreview"), "DriverPreview"),
} as const satisfies WidgetMap;
