import { lazyWidget, type WidgetMap } from "@/widgets/lazy-widget";

// Every widget the STM32 lessons reference, each in its own chunk.
export const stm32Widgets = {
  "st-pwm": lazyWidget(() => import("./PwmPreview"), "PwmPreview"),
  "st-uart": lazyWidget(() => import("./UartPreview"), "UartPreview"),
  "st-emulated": lazyWidget(() => import("./EmulatedPreview"), "EmulatedPreview"),
} as const satisfies WidgetMap;
