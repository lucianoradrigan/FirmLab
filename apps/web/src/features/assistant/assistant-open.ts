import { useSyncExternalStore } from "react";

// Whether PhD Radrigan's chat is open: one store, so the floating button, the home page's card and the
// help pages can all open it.

let open = false;
let opened = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export const assistantChat = {
  isOpen: () => open,
  /** True once it was opened: the panel then stays mounted, so closing it keeps the conversation. */
  wasOpened: () => opened,
  open: () => {
    if (open) return;
    open = true;
    opened = true;
    emit();
  },
  close: () => {
    if (!open) return;
    open = false;
    emit();
  },
  toggle: () => (open ? assistantChat.close() : assistantChat.open()),
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const useAssistantOpen = (): boolean =>
  useSyncExternalStore(assistantChat.subscribe, assistantChat.isOpen, () => false);
export const useAssistantOpened = (): boolean =>
  useSyncExternalStore(assistantChat.subscribe, assistantChat.wasOpened, () => false);
