import * as z from "zod/mini";
import { env } from "@/config/env";
import { fetchJson } from "@/lib/http";
import { createLogger } from "@/lib/logger";
import { createPersistentStore } from "@/lib/storage";
import { parseSeccion, setFixedSection } from "./section";
import { parseSwitch, setCourseBuildForMe, setCourseLipo } from "./course-options";

// Where the heavy services live (Etapa 12.1): the API, the runner and PhD Radrigan. By default, the
// same place that served the guide (env.apiBase: the laptop's own install, or the course server
// when the guide is hosted). A Lite or Standard install on a laptop can point them at a course
// server instead, so a weak laptop gets compiling, emulation and the tutor while the guide and the
// reader's progress stay local.
//
// A course server must run without a login to serve laptops (LAPTOP_CLIENTS=on, docs/servidor.md):
// its OIDC session cookie would be a third-party cookie here, which Safari blocks and Firefox
// partitions. So no cookies are sent: the requests are plain CORS.
//
// Two sources, both trusted, and never a URL parameter (a link could otherwise send a student's
// code and questions to any server):
//   1. what the reader typed in Settings (stored in this browser), which wins;
//   2. local-config.json next to index.html, written by the local launcher (`firmlab start
//      --server …`). A hosted guide does not serve it.

const log = createLogger("services");

/** A course server's address → its normalized origin-and-path base, or null if it is not one. */
export function normalizeServer(raw: string): string | null {
  const text = raw.trim();
  if (text === "") return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  // Plain http only for this computer: a course server carries the student's code and questions,
  // so it must use TLS (the deployment of docs/despliegue.md always does).
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (parsed.protocol === "http:" && !local) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

const chosen = createPersistentStore<unknown>("firmlab-server", "");
let launcherServer: string | null = null;
let lite = false;

// Etapa 24.1: `section` fixes Universidad or Colegio for everybody (a school's server or launcher).
// Etapa 28.1.2: `buildForMe` ("no") hides Colegio's «Build it for me» for the whole course.
// Línea T, T2c.3: `lipo` ("si") allows Colegio's LiPo kit for motors.
const LocalConfig = z.object({ server: z.optional(z.string()), section: z.optional(z.string()), buildForMe: z.optional(z.string()), lipo: z.optional(z.string()),
  // The launcher's Lite profile: this guide has no services of its own.
  lite: z.optional(z.boolean()),
});

/**
 * Reads local-config.json once at start-up (a missing file is the normal case). Bounded so a slow
 * or odd static host never delays the first paint by more than a moment.
 */
export async function loadLocalConfig(fetcher: typeof fetch = fetch): Promise<void> {
  launcherServer = null;
  lite = false;
  setFixedSection(null);
  setCourseBuildForMe(null);
  setCourseLipo(null);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const response = await fetcher("./local-config.json", { signal: controller.signal, cache: "no-store" });
    if (!response.ok) return;
    const config = LocalConfig.safeParse(await response.json());
    if (!config.success) return;
    lite = config.data.lite === true;
    setFixedSection(parseSeccion(config.data.section));
    setCourseBuildForMe(parseSwitch(config.data.buildForMe));
    setCourseLipo(parseSwitch(config.data.lipo));
    if (config.data.server === undefined) return;
    launcherServer = normalizeServer(config.data.server);
    if (launcherServer === null && config.data.server.trim() !== "") {
      log.warn("local-config.json names a server that is not a valid https address", { server: config.data.server });
    }
  } catch {
    // No launcher config: the services are where the guide came from.
  } finally {
    clearTimeout(timer);
  }
}

/** The course server in use, or null for the guide's own services. */
export function courseServer(): string | null {
  const typed = chosen.get();
  return (typeof typed === "string" ? normalizeServer(typed) : null) ?? launcherServer;
}

/** The course server the launcher configured (shown in Settings as the default). */
export const launcherCourseServer = (): string | null => launcherServer;

/** The course server the reader typed in Settings ("" for none). */
export function typedCourseServer(): string {
  const typed = chosen.get();
  return typeof typed === "string" ? typed : "";
}

/**
 * Saves the reader's course server ("" to go back to the default). Returns false, and saves
 * nothing, when the address is not a valid one.
 */
export function setCourseServer(raw: string): boolean {
  if (raw.trim() === "") {
    chosen.set("");
    return true;
  }
  const server = normalizeServer(raw);
  if (server === null) return false;
  chosen.set(server);
  return true;
}

/** Base URL of the services' API, without a trailing "/". */
export function apiBase(): string {
  const server = courseServer();
  return server === null ? env.apiBase : `${server}/api`;
}

/** Lite: this guide came without services, so there is nothing to ask and nothing went wrong. */
export class NoServices extends Error {
  constructor() {
    super("Lite: no services");
    this.name = "NoServices";
  }
}

/** Whether the place that served this guide has services: not in Lite. A course server may still have. */
export const hasOwnServices = (): boolean => !lite;

/**
 * A service's health. In Lite there is no service to ask, unless there is a course server: it fails
 * at once, as an unanswered request would, and the console stays clean.
 */
export async function fetchHealth<T extends z.ZodMiniType>(path: string, schema: T, signal?: AbortSignal): Promise<z.infer<T>> {
  if (lite && courseServer() === null) throw new NoServices();
  return fetchJson(serviceUrl(path), schema, signal);
}

/** A service URL: `serviceUrl("/runner/health")`. */
export const serviceUrl = (path: string): string => `${apiBase()}${path}`;

/**
 * Where a missing service would have to come from, for the notice that explains it: this laptop's
 * install, the course server the reader chose, or the server that hosts this guide.
 */
export function serviceOrigin(hostname: string = globalThis.location?.hostname ?? ""): "laptop" | "course-server" | "hosted" {
  if (courseServer() !== null) return "course-server";
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname) ? "laptop" : "hosted";
}
