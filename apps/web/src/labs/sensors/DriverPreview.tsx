import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import type { WidgetProps } from "@/widgets/types";

/**
 * The ESP32 sensor labs' preview (Etapa 17.5): the block's real driver and its example, compiled
 * to WebAssembly, run in this browser against sim-core's register models. The ESP32 itself is not
 * emulated, and the panel says so. SEN-06 (`driver-qemu`, C3.5) has no WebAssembly: its panel builds the
 * whole firmware and runs it in QEMU.
 */
export function DriverPreview({ lesson }: WidgetProps) {
  // Keyed by lab: going to the next lesson must not carry this one's edits (both have a main.c).
  return <LazyEmulatorPanel key={lesson.id} board="esp32-s3-devkitc1" lab={lesson.id} />;
}
