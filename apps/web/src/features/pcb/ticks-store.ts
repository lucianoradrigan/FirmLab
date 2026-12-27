import { createPersistentStore, useStore } from "@/lib/storage";

// The PCB tutorials' ticked steps, per browser, like the labs' (keys from domain/pcb/tutorials).
export const pcbTicks = createPersistentStore<Record<string, boolean>>("firmlab-pcb-ticks", {});

export const usePcbTicks = () => useStore(pcbTicks);

/** The tutorial the reader ticked last (Etapa 15.2): the PCB home's "Pick up where you left off". */
export const pcbLast = createPersistentStore<string | null>("firmlab-pcb-last", null);

export const usePcbLast = () => useStore(pcbLast);

/** The faults the reader has found (P8.6), by case: "m04". */
export const faultsFound = createPersistentStore<Record<string, boolean>>("firmlab-pcb-faults", {});
export const useFaultsFound = () => useStore(faultsFound);

export const togglePcbTick = (key: string) => {
  // Keys are "<unit id>:<step>" (domain/pcb/tutorials.ts tutorialKeys).
  const unit = key.split(":")[0];
  if (unit) pcbLast.set(unit);
  pcbTicks.set((prev) => {
    const next = { ...prev };
    if (next[key]) delete next[key];
    else next[key] = true;
    return next;
  });
};
