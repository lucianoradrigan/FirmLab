import { PYTHON_BOARDS } from "@/domain/emulator/pins";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { useBoard } from "@/platform/use-board";
import type { WidgetProps } from "@/widgets/types";

/**
 * The Raspberry Pi labs' preview (Etapa 14.3): the lab's own Python, run in Pyodide in this
 * browser with gpiozero on simulated pins, on the Pi the reader chose (the Pi 5 otherwise). The
 * code is the lesson's `code` environment when it names one (RPI-BME runs the bme688-smbus block,
 * BLK-bme688-smbus, Etapa 16.4), else the handbook lab of the same id.
 */
export function PiPreview({ lesson }: WidgetProps) {
  const board = useBoard();
  const id = PYTHON_BOARDS.has(board.id) ? board.id : "raspberry-pi-5";
  return <LazyEmulatorPanel board={id} lab={lesson.code ?? lesson.id} />;
}
