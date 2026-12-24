import { queryOptions } from "@tanstack/react-query";
import * as z from "zod/mini";
import { serviceUrl } from "@/platform/services";
import { fetchJson } from "@/lib/http";
import { createLogger } from "@/lib/logger";
import { createSseParser } from "./sse";

// PhD Radrigan, the course assistant (apps/api/firmlab_api/assistant): a local LLM behind Ollama, started
// by `make web-ai`. Off by default: the guide shows the assistant only when its health says so.

const log = createLogger("assistant");
const url = serviceUrl;

const Health = z.object({
  enabled: z.boolean(),
  llm: z.boolean(),
  model: z.string(),
  embedModel: z.string(),
  missing: z.array(z.string()),
  index: z.nullable(z.object({ chunks: z.number(), model: z.nullable(z.string()), built: z.nullable(z.string()) })),
  // Etapa 11.10: the backend mode (cpu, nvidia, amd, vulkan, native) and where the model is loaded.
  backend: z.optional(z.string()),
  device: z.optional(z.nullable(z.enum(["gpu", "partial", "cpu"]))),
});
export type AssistantHealth = z.infer<typeof Health>;

export const assistantHealthQuery = queryOptions({
  queryKey: ["assistant", "health"],
  queryFn: ({ signal }) => fetchJson(url("/assistant/health"), Health, signal),
  retry: false,
  staleTime: 60_000,
});

export const Source = z.object({
  n: z.number(),
  title: z.string(),
  url: z.string(),
  kind: z.string(),
  excerpt: z.string(),
});
export type Source = z.infer<typeof Source>;

const SourcesEvent = z.object({ sources: z.array(Source) });
const TokenEvent = z.object({ t: z.string() });
const DoneEvent = z.object({
  cited: z.array(z.number()),
  uncited: z.boolean(),
  model: z.string(),
  refused: z.optional(z.nullable(z.string())),
});
const ReplaceEvent = z.object({ text: z.string(), reason: z.string() });
export const PlatformLink = z.object({ route: z.string(), title: z.string(), kind: z.string() });
export type PlatformLink = z.infer<typeof PlatformLink>;
const LinksEvent = z.object({ links: z.array(PlatformLink) });
const ErrorEvent = z.object({ reason: z.string() });

export type ChatEvent =
  | { readonly kind: "queued"; readonly position: number }
  | { readonly kind: "sources"; readonly sources: readonly Source[] }
  | { readonly kind: "token"; readonly text: string }
  | { readonly kind: "replace"; readonly text: string; readonly reason: string }
  | { readonly kind: "links"; readonly links: readonly PlatformLink[] }
  | { readonly kind: "done"; readonly cited: readonly number[]; readonly uncited: boolean; readonly refused: string | null }
  | { readonly kind: "error"; readonly reason: string };

export interface ScreenContext {
  readonly route: string;
  readonly title: string;
  readonly lesson: string;
  /** The active board (its id and name): PhD Radrigan answers for it and links only its pages. */
  readonly board: string;
  readonly boardName: string;
  readonly serial: string;
  readonly build: string;
  readonly drc: string;
  readonly step: string;
  readonly project: string;
  /** Etapa 18.6: the last I²C transactions (simulated ms, ACK/NACK). */
  readonly i2c: string;
  /** Línea T, T5.3: the simulation's findings (sim-core/diagnosis), as codes and numbers. */
  readonly diagnosis: string;
}

export interface ChatRequest {
  readonly question: string;
  readonly locale: string;
  readonly mode: "tutor" | "direct";
  readonly context: ScreenContext;
  readonly history: readonly { readonly role: "user" | "assistant"; readonly text: string }[];
  /** Etapa 24.5: Colegio's rules (FIRMLAB_SECCION on the server overrides it). */
  readonly nivel?: "universidad" | "colegio";
}

const QueuedEvent = z.object({ position: z.number().check(z.int(), z.positive()) });

/** One server-sent event as a typed chat event, or null when it is not one we know. */
export function toChatEvent(event: string, data: string): ChatEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  if (event === "queued") {
    // Etapa 12.6: waiting in line for the model; 1 = next.
    const p = QueuedEvent.safeParse(json);
    return p.success ? { kind: "queued", position: p.data.position } : null;
  }
  if (event === "sources") {
    const p = SourcesEvent.safeParse(json);
    return p.success ? { kind: "sources", sources: p.data.sources } : null;
  }
  if (event === "token") {
    const p = TokenEvent.safeParse(json);
    return p.success ? { kind: "token", text: p.data.t } : null;
  }
  if (event === "done") {
    const p = DoneEvent.safeParse(json);
    return p.success
      ? { kind: "done", cited: p.data.cited, uncited: p.data.uncited, refused: p.data.refused ?? null }
      : null;
  }
  if (event === "replace") {
    const p = ReplaceEvent.safeParse(json);
    return p.success ? { kind: "replace", text: p.data.text, reason: p.data.reason } : null;
  }
  if (event === "links") {
    const p = LinksEvent.safeParse(json);
    return p.success ? { kind: "links", links: p.data.links } : null;
  }
  if (event === "error") {
    const p = ErrorEvent.safeParse(json);
    return p.success ? { kind: "error", reason: p.data.reason } : null;
  }
  return null;
}

/** Asks one question; `onEvent` sees the sources, each piece of the answer, then done or error. */
export async function streamChat(
  request: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url("/assistant/chat"), {
      method: "POST",
      body: JSON.stringify(request),
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      signal,
    });
  } catch (error) {
    if (signal?.aborted) return;
    log.warn("assistant unreachable", { error: String(error) });
    onEvent({ kind: "error", reason: "llm_offline" });
    return;
  }
  if (!response.ok || !response.body) {
    onEvent({ kind: "error", reason: response.status === 429 ? "busy" : "failed" });
    return;
  }
  const parser = createSseParser();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let finished = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const raw of parser.push(value)) {
        const event = toChatEvent(raw.event, raw.data);
        if (!event) continue;
        if (event.kind === "done" || event.kind === "error") finished = true;
        onEvent(event);
      }
    }
  } catch (error) {
    if (signal?.aborted) return;
    log.warn("assistant stream broke", { error: String(error) });
  }
  if (!finished && !signal?.aborted) onEvent({ kind: "error", reason: "interrupted" });
}
