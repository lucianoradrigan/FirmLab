import type {
  ChipBlock,
  ChipFact,
  ChipPin,
  ClockEdge,
  ClockNode,
  Gotcha,
  HeadlineNumber,
  MemoryRegion,
  PowerMode,
} from "@/domain/chip";
import { chipFor } from "@/platform/chip-registry";

// Everything the chip pages show, in one object: loaded lazily by chipContentQuery
// (src/content/queries.ts) and localized with the "chip" overlay. The data lives in the board's
// microcontroller pack (packs/mcus/<mcu>/chip.json).

export interface ChipContent {
  readonly headline: readonly HeadlineNumber[];
  readonly facts: readonly ChipFact[];
  readonly blocks: readonly ChipBlock[];
  readonly pins: readonly ChipPin[];
  readonly gotchas: readonly Gotcha[];
  readonly memory: readonly MemoryRegion[];
  readonly clocks: { readonly nodes: readonly ClockNode[]; readonly edges: readonly ClockEdge[] };
  readonly power: readonly PowerMode[];
}

// The interactive chip pages are the ESP32-S3's: the only microcontroller with a chip.json. They
// show only while the active board has one (app/routes/chip/chip-layout-route.tsx).
export const CHIP: ChipContent = chipFor("esp32s3");
