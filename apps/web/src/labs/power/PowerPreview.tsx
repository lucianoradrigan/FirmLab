import { POWER_LABS } from "@/content/power-labs";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { SystemPreview } from "@/labs/arduino/systems/SystemPreview";
import type { WidgetProps } from "@/widgets/types";

/** The lab's program in QEMU, and next to it the cell and the charger it works with, when it has them. */
export function PowerPreview(props: WidgetProps) {
  return POWER_LABS[props.lesson.id] ? <SystemPreview {...props} /> : <LazyEmulatorPanel board="esp32-s3-devkitc1" lab={props.lesson.id} />;
}
