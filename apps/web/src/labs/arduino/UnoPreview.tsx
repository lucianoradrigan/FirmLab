import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import type { WidgetProps } from "@/widgets/types";

const BOARD = "arduino-uno-r3";

/**
 * The Arduino Uno labs' preview: the lab's own code, compiled on the runner to a .hex and run in
 * avr8js in this browser (Etapa 11.2). There is no simulated mode: the emulator is light enough.
 */
export function UnoPreview({ lesson }: WidgetProps) {
  return <LazyEmulatorPanel board={BOARD} lab={lesson.id} />;
}
