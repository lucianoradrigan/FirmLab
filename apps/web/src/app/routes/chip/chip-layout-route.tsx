import { BoardBar } from "@/features/board/BoardBar";
import { ChipSection } from "@/features/chip/ChipSection";
import { McuSheet } from "@/features/chip/McuSheet";
import { ReferenceDrawer } from "@/features/reference/ReferenceDrawer";
import { useActiveBoard } from "@/platform/board-store";
import { hasChipAtlas } from "@/platform/chip-atlas";

// Lazy route module: the chip section, its page pills and the page under them, and the reference
// reader that any page's citation opens with `?ref=`. The interactive pages exist for the ESP32-S3
// only: on a board with another microcontroller, its MCU sheet takes their place.
export function Component() {
  const board = useActiveBoard();
  if (!hasChipAtlas(board.mcu)) {
    return (
      <>
        <BoardBar section="chip" icon="chip" />
        <McuSheet />
      </>
    );
  }
  return (
    <>
      <BoardBar section="chip" icon="chip" />
      <ChipSection />
      <ReferenceDrawer />
    </>
  );
}
