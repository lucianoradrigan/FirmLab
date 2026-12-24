import { queryOptions } from "@tanstack/react-query";
import * as z from "zod/mini";
import { fetchHealth, serviceUrl } from "@/platform/services";
import { fetchJson } from "@/lib/http";
import { createLogger } from "@/lib/logger";

// The FirmLab API (apps/api, `make api`): ERC/DRC with KiCad 10 and the guided part search.
// It is optional: the PCB pages say what needs it, and everything else works without it.

const log = createLogger("api");

const url = serviceUrl;
const seg = (s: string) => encodeURIComponent(s);

// ---------------------------------------------------------------- shapes
const Item = z.object({ description: z.string(), x: z.optional(z.nullable(z.number())), y: z.optional(z.nullable(z.number())) });
export const Violation = z.object({
  group: z.enum(["erc", "drc", "unconnected", "parity"]),
  severity: z.string(),
  type: z.string(),
  description: z.string(),
  items: z.array(Item),
});
export type Violation = z.infer<typeof Violation>;
const CheckPart = z.union([
  z.object({ ran: z.literal(false) }),
  z.object({
    ran: z.literal(true),
    errors: z.number(),
    warnings: z.number(),
    violations: z.array(Violation),
    parity: z.optional(z.boolean()),
  }),
]);
export type CheckPart = z.infer<typeof CheckPart>;
export const CheckReport = z.object({
  project: z.string(),
  files: z.number(),
  kicad: z.string(),
  erc: CheckPart,
  drc: CheckPart,
  ms: z.number(),
});
export type CheckReport = z.infer<typeof CheckReport>;

const Health = z.object({ ok: z.boolean(), kicad: z.string() });

const SymbolHit = z.object({
  kind: z.literal("symbol"),
  lib: z.string(),
  name: z.string(),
  description: z.string(),
  keywords: z.string(),
  datasheet: z.string(),
  footprint: z.string(),
  pins: z.number(),
});
export type SymbolHit = z.infer<typeof SymbolHit>;
const FootprintHit = z.object({
  kind: z.literal("footprint"),
  lib: z.string(),
  name: z.string(),
  description: z.string(),
  keywords: z.string(),
  pads: z.number(),
  model: z.string(),
});
export type FootprintHit = z.infer<typeof FootprintHit>;

export const ComponentPin = z.object({
  number: z.number(),
  name: z.string(),
  type: z.string(),
  side: z.string(),
  role: z.string(),
});
export const Component = z.object({
  id: z.string(),
  mpn: z.string(),
  manufacturer: z.string(),
  description: z.string(),
  keywords: z.array(z.string()),
  datasheet: z.object({
    title: z.string(),
    url: z.string(),
    find: z.array(z.object({ what: z.string(), where: z.string() })),
  }),
  package: z.object({
    name: z.string(),
    pins: z.number(),
    pitch: z.number(),
    body: z.object({ w: z.number(), h: z.number() }),
    kicadFootprint: z.string(),
  }),
  kicad: z.object({ symbol: z.nullable(z.string()), related: z.optional(z.string()), note: z.optional(z.string()) }),
  source: z.string(),
  pins: z.array(ComponentPin),
});
export type Component = z.infer<typeof Component>;

const SearchResult = z.object({
  query: z.string(),
  kicad: z.optional(z.string()),
  components: z.array(Component),
  symbols: z.array(SymbolHit),
  footprints: z.array(FootprintHit),
  links: z.array(z.object({ source: z.string(), url: z.string() })),
});
export type SearchResult = z.infer<typeof SearchResult>;

const SymbolPin = z.object({ number: z.string(), name: z.string(), type: z.string() });
const SymbolDetails = z.extend(SymbolHit, { pinList: z.array(SymbolPin), footprints: z.array(FootprintHit) });
export type SymbolDetails = z.infer<typeof SymbolDetails>;

const Pad = z.object({
  number: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  tht: z.boolean(),
  paste: z.boolean(),
  mask: z.boolean(),
});
const Box = z.nullable(z.object({ w: z.number(), h: z.number() }));
const FootprintDetails = z.object({
  lib: z.string(),
  name: z.string(),
  description: z.string(),
  smd: z.boolean(),
  pads: z.array(Pad),
  padCount: z.number(),
  pitch: z.nullable(z.number()),
  pad1: z.nullable(Pad),
  courtyard: Box,
  fab: Box,
  models: z.array(z.string()),
});
export type FootprintDetails = z.infer<typeof FootprintDetails>;

// ---------------------------------------------------------------- queries
export const healthQuery = queryOptions({
  queryKey: ["api", "health"],
  queryFn: ({ signal }) => fetchHealth("/health", Health, signal),
  retry: false,
  staleTime: 30_000,
});

export const searchQuery = (q: string) =>
  queryOptions({
    queryKey: ["api", "parts", "search", q],
    queryFn: ({ signal }) => fetchJson(url(`/parts/search?q=${seg(q)}`), SearchResult, signal),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

export const symbolQuery = (lib: string, name: string) =>
  queryOptions({
    queryKey: ["api", "parts", "symbol", lib, name],
    queryFn: ({ signal }) => fetchJson(url(`/parts/symbol/${seg(lib)}/${seg(name)}`), SymbolDetails, signal),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

export const footprintQuery = (lib: string, name: string) =>
  queryOptions({
    queryKey: ["api", "parts", "footprint", lib, name],
    queryFn: ({ signal }) => fetchJson(url(`/parts/footprint/${seg(lib)}/${seg(name)}`), FootprintDetails, signal),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

export const symbolSvgUrl = (lib: string, name: string) => url(`/parts/symbol/${seg(lib)}/${seg(name)}/svg`);
export const componentSymbolSvgUrl = (id: string) => url(`/parts/component/${seg(id)}/symbol/svg`);
export const footprintSvgUrl = (lib: string, name: string) => url(`/parts/footprint/${seg(lib)}/${seg(name)}/svg`);
export const footprintGlbUrl = (lib: string, name: string) => url(`/parts/footprint/${seg(lib)}/${seg(name)}/glb`);

// ---------------------------------------------------------------- actions
/** The API refused the request; `reason` is its machine-readable detail ("not_zip", "unsafe_path"…). */
export class ApiError extends Error {
  readonly status: number;
  readonly reason: string;
  constructor(status: number, reason: string) {
    super(`API ${status}: ${reason}`);
    this.name = "ApiError";
    this.status = status;
    this.reason = reason;
  }
}

async function post(path: string, body: BodyInit, headers: HeadersInit = {}): Promise<Response> {
  const response = await fetch(url(path), { method: "POST", body, headers });
  if (!response.ok) {
    let reason = "failed";
    try {
      const detail: unknown = ((await response.json()) as { detail?: unknown }).detail;
      if (typeof detail === "string") reason = detail;
    } catch {
      // not JSON: keep the generic reason
    }
    log.warn("request refused", { path, status: response.status, reason });
    throw new ApiError(response.status, reason);
  }
  return response;
}

/** ERC and DRC of a zipped KiCad project, by kicad-cli on the server. */
export async function checkProject(file: Blob, name: string): Promise<CheckReport> {
  const form = new FormData();
  form.append("file", file, name);
  const parsed = CheckReport.safeParse(await (await post("/kicad/check", form)).json());
  if (!parsed.success) throw new Error("unexpected check report");
  return parsed.data;
}

export interface LibraryRequest {
  readonly symbol: { readonly lib: string; readonly name: string } | { readonly component: string };
  readonly footprint: { readonly lib: string; readonly name: string };
  readonly nickname: string;
}

/** Step 5: the project-local library as a ZIP. */
export async function projectLibrary(request: LibraryRequest): Promise<Blob> {
  const response = await post("/parts/project-library", JSON.stringify(request), { "Content-Type": "application/json" });
  return response.blob();
}
