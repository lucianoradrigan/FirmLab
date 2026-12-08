import { useEffect, useRef, useState } from "react";
import * as z from "zod/mini";
import {
  type ChatEvent,
  type ChatRequest,
  PlatformLink,
  Source,
  streamChat,
} from "@/domain/assistant/assistant-api";

export interface Exchange {
  readonly id: number;
  readonly question: string;
  readonly answer: string;
  readonly sources: readonly Source[];
  readonly links: readonly PlatformLink[];
  readonly status: "searching" | "answering" | "done" | "error" | "stopped";
  readonly uncited: boolean;
  /** Why PhD Radrigan held back: "code", "off_topic", "instructions", or null. */
  readonly refused: string | null;
  readonly error: string | null;
  /** Place in line for the model while others are answered first (1 = next), Etapa 12.6. */
  readonly place?: number;
}

/** Applies one streamed event to the exchange it belongs to. */
export function reduceExchange(exchange: Exchange, event: ChatEvent): Exchange {
  switch (event.kind) {
    case "queued":
      return { ...exchange, place: event.position };
    case "sources":
      return { ...exchange, place: undefined, sources: event.sources, status: "answering" };
    case "token":
      return { ...exchange, answer: exchange.answer + event.text, status: "answering" };
    case "replace":
      return { ...exchange, answer: event.text, refused: event.reason === "links" ? exchange.refused : event.reason };
    case "links":
      return { ...exchange, links: event.links };
    case "done":
      return { ...exchange, status: "done", uncited: event.uncited, refused: event.refused ?? exchange.refused };
    case "error":
      return { ...exchange, status: "error", error: event.reason };
  }
}

// The conversation lives for the browser tab's session only: a reload keeps it, closing the tab
// forgets it. Nothing is sent anywhere but the local model.
const KEY = "embedded-ia.dr-siete.session";
const Saved = z.array(
  z.object({
    id: z.number(),
    question: z.string(),
    answer: z.string(),
    sources: z.array(Source),
    links: z.array(PlatformLink),
    status: z.enum(["done", "error", "stopped"]),
    uncited: z.boolean(),
    refused: z.nullable(z.string()),
    error: z.nullable(z.string()),
  }),
);

export function loadSession(storage: Pick<Storage, "getItem"> | null): readonly Exchange[] {
  try {
    const raw = storage?.getItem(KEY);
    const parsed = raw ? Saved.safeParse(JSON.parse(raw)) : null;
    return parsed?.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveSession(storage: Pick<Storage, "setItem" | "removeItem"> | null, exchanges: readonly Exchange[]): void {
  const finished = exchanges.filter((e) => e.status === "done" || e.status === "error" || e.status === "stopped");
  try {
    if (finished.length === 0) storage?.removeItem(KEY);
    else storage?.setItem(KEY, JSON.stringify(finished.slice(-20)));
  } catch {
    // Storage full or blocked: the conversation still works, it just won't survive a reload.
  }
}

const session = (): Storage | null => (typeof sessionStorage === "undefined" ? null : sessionStorage);

type Ask = Omit<ChatRequest, "history">;

/** The conversation: questions, streamed answers, and a stop button's abort. */
export function useAssistantChat() {
  const [exchanges, setExchanges] = useState<readonly Exchange[]>(() => loadSession(session()));
  const controller = useRef<AbortController | null>(null);
  const nextId = useRef(Math.max(0, ...exchanges.map((e) => e.id)) + 1);
  const busy = exchanges.some((e) => e.status === "searching" || e.status === "answering");

  useEffect(() => {
    if (!busy) saveSession(session(), exchanges);
  }, [exchanges, busy]);

  const update = (id: number, change: (e: Exchange) => Exchange) =>
    setExchanges((all) => all.map((e) => (e.id === id ? change(e) : e)));

  const ask = async (request: Ask) => {
    if (busy) return;
    const id = nextId.current++;
    const history = exchanges
      .filter((e) => e.status === "done" && !e.refused)
      .slice(-3)
      .flatMap((e) => [
        { role: "user" as const, text: e.question },
        { role: "assistant" as const, text: e.answer.slice(0, 3500) },
      ]);
    const fresh: Exchange = {
      id,
      question: request.question,
      answer: "",
      sources: [],
      links: [],
      status: "searching",
      uncited: false,
      refused: null,
      error: null,
    };
    setExchanges((all) => [...all, fresh]);
    const abort = new AbortController();
    controller.current = abort;
    await streamChat({ ...request, history }, (event) => update(id, (e) => reduceExchange(e, event)), abort.signal);
    if (controller.current === abort) controller.current = null;
  };

  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setExchanges((all) =>
      all.map((e) => (e.status === "searching" || e.status === "answering" ? { ...e, status: "stopped" } : e)),
    );
  };

  const clear = () => {
    stop();
    setExchanges([]);
  };

  return { exchanges, busy, ask, stop, clear };
}
