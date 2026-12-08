import { BoardBar } from "@/features/board/BoardBar";
import { ChipSection } from "@/features/chip/ChipSection";
import { ChipMcuContext } from "@/features/chip/hooks/chip-mcu";
import { McuSheet } from "@/features/chip/McuSheet";
import { ReferenceDrawer } from "@/features/reference/ReferenceDrawer";
import { useActiveBoard } from "@/platform/board-store";
import { hasChipAtlas } from "@/platform/chip-atlas";

// Lazy route module: the chip section, its page pills and the page under them, and the reference
// reader that any page's citation opens with `?ref=`. The pages show the active board's
// microcontroller when it has a chip.json (Etapa 13.9); a microcontroller without one (a board
// the student added) gets its MCU sheet instead.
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
    <ChipMcuContext value={board.mcu}>
      <BoardBar section="chip" icon="chip" />
      <ChipSection />
      <ReferenceDrawer />
    </ChipMcuContext>
  );
}
