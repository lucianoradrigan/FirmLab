import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// Every widget the STM32 lessons reference, each in its own chunk.
export const stm32Widgets = {
  "st-pwm": lazyWidget(() => import("./PwmPreview"), "PwmPreview"),
  "st-uart": lazyWidget(() => import("./UartPreview"), "UartPreview"),
  // Línea T, T6 (ST-27).
  "uart-rx": lazyWidget(() => import("./UartRxPreview"), "UartRxPreview"),
  "st-emulated": lazyWidget(() => import("./EmulatedPreview"), "EmulatedPreview"),
} as const satisfies WidgetMap;
