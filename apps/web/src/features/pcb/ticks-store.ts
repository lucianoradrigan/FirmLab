import { createPersistentStore, useStore } from "@/lib/storage";

// The PCB tutorials' ticked steps, per browser, like the labs' (keys from domain/pcb/tutorials).
export const pcbTicks = createPersistentStore<Record<string, boolean>>("embedded-ia-pcb-ticks", {});

export const usePcbTicks = () => useStore(pcbTicks);

export const togglePcbTick = (key: string) =>
  pcbTicks.set((prev) => {
    const next = { ...prev };
    if (next[key]) delete next[key];
    else next[key] = true;
    return next;
  });
