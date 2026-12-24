import { queryOptions } from "@tanstack/react-query";
import * as z from "zod/mini";
import { fetchHealth, serviceUrl } from "@/platform/services";
import { fetchJson } from "@/lib/http";
import { createLogger } from "@/lib/logger";

// The runner (apps/runner, started by `make web`): it compiles the student's code and runs the
// firmware in QEMU or Renode, each job in a throwaway container. Optional, like the PCB API: the
// lab widgets keep their simulated mode and say how to start it.

const log = createLogger("runner");

const url = serviceUrl;
const seg = (s: string) => encodeURIComponent(s);

// "hex": the Arduino Uno's Intel HEX, run in the browser (avr8js) rather than on the server.
// "py": a Raspberry Pi's Python program (Etapa 14.3): never built by the runner, run as written.
// "wasm": an ESP32 sensor lab compiled to WebAssembly (Etapa 17.5), run in the browser against
// sim-core's register models: the runner compiles it, or the build carries the reference one.
const Format = z.enum(["bin", "elf", "hex", "py", "wasm"]);

const LabSource = z.object({
  board: z.string(),
  id: z.string(),
  title: z.string(),
  format: Format,
  files: z.record(z.string(), z.string()),
});
export type LabSource = z.infer<typeof LabSource>;

export const Diagnostic = z.object({
  file: z.string(),
  line: z.number(),
  column: z.number(),
  severity: z.enum(["error", "warning"]),
  message: z.string(),
});
export type Diagnostic = z.infer<typeof Diagnostic>;

export const BuildResult = z.object({
  id: z.string(),
  board: z.string(),
  lab: z.string(),
  format: Format,
  ok: z.boolean(),
  timedOut: z.boolean(),
  ms: z.number(),
  log: z.string(),
  diagnostics: z.array(Diagnostic),
  /** Relative to the site root ("api/build/<id>/firmware"), or null when it did not compile. */
  firmware: z.nullable(z.string()),
});
export type BuildResult = z.infer<typeof BuildResult>;

const Health = z.object({
  ok: z.boolean(),
  docker: z.nullable(z.string()),
  images: z.record(z.string(), z.boolean()),
  /** Etapa 17.5: whether the runner has wasi-sdk to compile an edited ESP32 sensor lab. */
  wasm: z.optional(z.boolean()),
});

/** Why the runner refused a request: the codes apps/runner sends (labs.LabError). */
export class RunnerError extends Error {
  readonly status: number;
  readonly reason: string;
  constructor(status: number, reason: string) {
    super(`runner ${status}: ${reason}`);
    this.name = "RunnerError";
    this.status = status;
    this.reason = reason;
  }
}

export const runnerHealthQuery = queryOptions({
  queryKey: ["runner", "health"],
  queryFn: ({ signal }) => fetchHealth("/runner/health", Health, signal),
  retry: false,
  staleTime: 30_000,
});

export const labSourceQuery = (board: string, lab: string) =>
  queryOptions({
    queryKey: ["runner", "lab", board, lab],
    queryFn: ({ signal }) => fetchJson(url(`/build/labs/${seg(board)}/${seg(lab)}`), LabSource, signal),
    staleTime: Number.POSITIVE_INFINITY,
  });

export async function buildFirmware(
  request: {
    readonly board: string;
    readonly lab: string;
    readonly files: Readonly<Record<string, string>>;
    /** Etapa 27: a SEN lab is "wasm" by default; "bin" builds the whole firmware for QEMU. */
    readonly format?: "bin";
  },
  signal?: AbortSignal,
): Promise<BuildResult> {
  const response = await fetch(url("/build"), {
    method: "POST",
    body: JSON.stringify(request),
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    let reason = "failed";
    try {
      const detail: unknown = ((await response.json()) as { detail?: unknown }).detail;
      if (typeof detail === "string") reason = detail;
    } catch {
      // not JSON (the dev proxy answers 502 when the runner is down): keep the generic reason
    }
    log.warn("build refused", { status: response.status, reason });
    throw new RunnerError(response.status, reason);
  }
  const parsed = BuildResult.safeParse(await response.json());
  if (!parsed.success) throw new RunnerError(response.status, "unexpected_response");
  return parsed.data;
}

/** Where to download a compiled firmware (to flash a real board with it). */
export const firmwareDownloadUrl = (build: BuildResult): string | null =>
  build.firmware === null || build.format === "py" || (build.format === "wasm" && build.id === "") ? null : url(`/build/${seg(build.id)}/firmware`);

/** The emulator's WebSocket, next to the API: same origin (the dev server proxies it) or the course server. */
export function emulatorSocketUrl(base: string = window.location.href): string {
  const target = new URL(url("/emulate"), base);
  target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
  return target.toString();
}
