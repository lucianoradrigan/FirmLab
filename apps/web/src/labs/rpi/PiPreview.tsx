import { PYTHON_BOARDS } from "@/domain/emulator/pins";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { useBoard } from "@/platform/use-board";
import type { WidgetProps } from "@/widgets/types";

/**
 * The Raspberry Pi labs' preview (Etapa 14.3): the lab's own Python, run in Pyodide in this
 * browser with gpiozero on simulated pins, on the Pi the reader chose (the Pi 5 otherwise).
 */
export function PiPreview({ lesson }: WidgetProps) {
  const board = useBoard();
  const id = PYTHON_BOARDS.has(board.id) ? board.id : "raspberry-pi-5";
  return <LazyEmulatorPanel board={id} lab={lesson.id} />;
}
