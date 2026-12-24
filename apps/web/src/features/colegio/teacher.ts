import { useQuery } from "@tanstack/react-query";
import * as z from "zod/mini";
import { COLEGIO_EXTRA, COLEGIO_MAIN, type ColegioProject, type Material } from "@/content/colegio/projects";
import { fetchJson } from "@/lib/http";
import { createPersistentStore, useStore } from "@/lib/storage";
import { serviceUrl } from "@/platform/services";

// Etapa 24.4: teacher mode, which shows the challenges' solutions.
// - Without a login (Lite, or a server with FIRMLAB_DOCENTES=open): a switch in this browser, with
//   the warning that the solutions stay visible on this computer.
// - On a server with a login (FIRMLAB_DOCENTES=<groups>): only the teacher groups get it.
// Either way it hides, it does not protect: the solutions are in the public repository and in the
// guide's files (docs/colegio.md says so).

const switchStore = createPersistentStore<boolean>("firmlab-colegio-docente", false);

const ColegioInfo = z.object({
  section: z.nullable(z.string()),
  teachers: z.enum(["open", "login"]),
  teacher: z.boolean(),
});
export type ColegioInfo = z.infer<typeof ColegioInfo>;

/** What the course server says; null without one (Lite) or with an older one. */
export function useColegioServer(): ColegioInfo | null | undefined {
  const query = useQuery({
    queryKey: ["colegio", "info"],
    // Lite (no API) or a server older than 0.24: no answer is the normal case, not an error.
    queryFn: ({ signal }) => fetchJson(serviceUrl("/colegio"), ColegioInfo, signal).catch((): ColegioInfo | null => null),
    retry: false,
    staleTime: 60_000,
  });
  if (query.isPending) return undefined;
  return query.data ?? null;
}

export interface TeacherMode {
  /** "switch": the reader turns it on here; "login": the server decides. */
  readonly kind: "switch" | "login";
  readonly on: boolean;
  readonly set: (on: boolean) => void;
}

/** The pure rule, for the tests: the server's answer (null: none) and the switch. */
export function teacherModeOf(server: ColegioInfo | null, switchOn: boolean): { kind: "switch" | "login"; on: boolean } {
  if (server?.teachers === "login") return { kind: "login", on: server.teacher };
  return { kind: "switch", on: switchOn };
}

export function useTeacherMode(): TeacherMode {
  const server = useColegioServer();
  const switchOn = useStore(switchStore);
  const mode = teacherModeOf(server ?? null, switchOn);
  return { ...mode, set: (on) => switchStore.set(on) };
}

/**
 * A group's kit for the ten projects: each item as many times as the project that needs most of it
 * (the parts are used again from one project to the next).
 */
export const groupKit = (): Material[] => kitOf(COLEGIO_MAIN);

/** Línea T, T2b.10: what the extra projects add to that kit. */
export function extraKit(): Material[] {
  const have = new Map(groupKit().map((m) => [m.item, m.qty]));
  return kitOf(COLEGIO_EXTRA)
    .map((m) => ({ item: m.item, qty: m.qty - (have.get(m.item) ?? 0) }))
    .filter((m) => m.qty > 0);
}

function kitOf(projects: readonly ColegioProject[]): Material[] {
  const most = new Map<string, number>();
  for (const p of projects) for (const m of p.materials) most.set(m.item, Math.max(most.get(m.item) ?? 0, m.qty));
  return [...most].map(([item, qty]) => ({ item, qty }));
}
