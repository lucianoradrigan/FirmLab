// Parts added from the platform (#/parts/new, apps/api user_parts.py): fetched at start-up and after
// every change, kept in this browser for offline visits. A stored part that no longer passes the
// user-part checks (pack-schema user-part.ts) is left out. They wire, draw and check like the
// course's parts; they are never simulated.
import type { ModulePack } from "@firmlab/pack-schema/module";
import { checkUserPart } from "@firmlab/pack-schema/user-part";
import { useSyncExternalStore } from "react";
import * as z from "zod/mini";
import { env } from "@/config/env";
import { createLogger } from "@/lib/logger";
import { createPersistentStore } from "@/lib/storage";
import { hasOwnServices } from "./services";

const log = createLogger("user-parts");

const Listing = z.object({ parts: z.array(z.unknown()), canEdit: z.boolean() });

interface State {
  readonly parts: ReadonlyMap<string, ModulePack>;
  /** Whether this reader may add and remove parts (the server's BOARDS_EDITORS). */
  readonly canEdit: boolean;
  /** Whether the API answered since the page opened (false: offline, or no API). */
  readonly live: boolean;
}

const cache = createPersistentStore<unknown>("firmlab-user-parts", { parts: [], canEdit: false });

/** The course's own part ids are passed in (module-registry), so a stored part can never shadow one. */
let courseIds: ReadonlySet<string> = new Set();

function stateOf(raw: unknown, live: boolean): State {
  const parsed = Listing.safeParse(raw);
  const listing = parsed.success ? parsed.data : { parts: [], canEdit: false };
  const parts = new Map<string, ModulePack>();
  for (const json of listing.parts) {
    const report = checkUserPart(json, new Set([...courseIds, ...parts.keys()]));
    if (report.part) parts.set(report.part.id, report.part);
    else log.warn("part left out: it does not pass the checks", { issues: report.issues.map((i) => i.code).join(",") });
  }
  return { parts, canEdit: live && listing.canEdit, live };
}

let state: State = { parts: new Map(), canEdit: false, live: false };
const listeners = new Set<() => void>();

export const userParts = {
  get: (): State => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Called once by module-registry with the course's ids; draws the last list kept in this browser. */
export function initUserParts(ids: ReadonlySet<string>): void {
  courseIds = ids;
  state = stateOf(cache.get(), false);
}

/** Ask the API again; keeps the last list when it does not answer. */
export async function refreshUserParts(): Promise<void> {
  if (!hasOwnServices()) return;
  try {
    const response = await fetch(`${env.apiBase}/user-parts`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const raw: unknown = await response.json();
    if (!Listing.safeParse(raw).success) throw new Error("unexpected shape");
    cache.set(raw);
    state = stateOf(raw, true);
    listeners.forEach((l) => l());
  } catch (error) {
    log.info("parts API not available", { error: String(error) });
  }
}

/** Re-renders when the added parts change (the catalogue, the project's part picker). */
export const useUserParts = (): State => useSyncExternalStore(userParts.subscribe, userParts.get, userParts.get);
