import * as z from "zod/mini";
import { env } from "@/config/env";
import { createLogger } from "@/lib/logger";
import { refreshUserParts } from "@/platform/user-parts";

const log = createLogger("part-kit-api");

const IssueSchema = z.object({
  code: z.string(),
  field: z.string(),
  params: z.optional(z.record(z.string(), z.union([z.string(), z.number()]))),
});
export type ServerIssue = z.infer<typeof IssueSchema>;

export type SaveResult =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly reason: string; readonly issues: readonly ServerIssue[] };

/** Sends a part to the API, which checks it again (apps/api user_parts.py) and keeps it. */
export async function addPart(part: Record<string, unknown>): Promise<SaveResult> {
  let response: Response;
  try {
    response = await fetch(`${env.apiBase}/user-parts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(part),
    });
  } catch (error) {
    log.warn("parts API unreachable", { error: String(error) });
    return { ok: false, reason: "offline", issues: [] };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const id = z.object({ id: z.string() }).safeParse(body);
    await refreshUserParts();
    return id.success ? { ok: true, id: id.data.id } : { ok: false, reason: "failed", issues: [] };
  }
  const refused = z.object({ detail: z.string(), issues: z.optional(z.array(IssueSchema)) }).safeParse(body);
  return {
    ok: false,
    reason: refused.success ? refused.data.detail : `status-${response.status}`,
    issues: refused.success ? (refused.data.issues ?? []) : [],
  };
}

/** Removes a part added from the platform. */
export async function deletePart(id: string): Promise<boolean> {
  const response = await fetch(`${env.apiBase}/user-parts/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  if (response?.ok) await refreshUserParts();
  return Boolean(response?.ok);
}
