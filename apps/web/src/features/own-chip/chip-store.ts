import { CHIP_MAX_CHARS } from "@firmlab/sim-core/parts";
import { createPersistentStore, useStore } from "@/lib/storage";

// The table as the student is writing it, in this browser. The key starts with "firmlab", so the progress
// file (Settings) carries it; what is read back is only a text, that the table's reader checks each time.
// One letter over the limit is kept, so that the reader can say it is too long.
const store = createPersistentStore<unknown>("firmlab-own-chip", null);

export function useChipText(fallback: string): readonly [string, (text: string) => void] {
  const raw = useStore(store);
  return [typeof raw === "string" && raw.length <= CHIP_MAX_CHARS + 1 ? raw : fallback, (text) => store.set(text.slice(0, CHIP_MAX_CHARS + 1))];
}
