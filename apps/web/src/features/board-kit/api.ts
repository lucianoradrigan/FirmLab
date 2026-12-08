import * as z from "zod/mini";
import { env } from "@/config/env";
import { createLogger } from "@/lib/logger";
import { refreshUserBoards } from "@/platform/user-boards";

const log = createLogger("board-kit-api");

const IssueSchema = z.object({
  step: z.string(),
  code: z.string(),
  field: z.string(),
  message: z.string(),
  line: z.optional(z.number()),
  params: z.optional(z.record(z.string(), z.unknown())),
});
export type ServerIssue = z.infer<typeof IssueSchema>;

export type SaveResult =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly reason: string; readonly issues: readonly ServerIssue[] };

/** Sends a kit ZIP to the API, which checks it again and keeps it. */
export async function addBoard(zip: Uint8Array): Promise<SaveResult> {
  const form = new FormData();
  form.append("file", new Blob([zip.slice()], { type: "application/zip" }), "kit.zip");
  let response: Response;
  try {
    response = await fetch(`${env.apiBase}/boards`, { method: "POST", body: form });
  } catch (error) {
    log.warn("boards API unreachable", { error: String(error) });
    return { ok: false, reason: "offline", issues: [] };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const id = z.object({ id: z.string() }).safeParse(body);
    await refreshUserBoards();
    return id.success ? { ok: true, id: id.data.id } : { ok: false, reason: "failed", issues: [] };
  }
  const refused = z.object({ detail: z.string(), issues: z.optional(z.array(IssueSchema)) }).safeParse(body);
  return {
    ok: false,
    reason: refused.success ? refused.data.detail : `status-${response.status}`,
    issues: refused.success ? (refused.data.issues ?? []) : [],
  };
}

/** Removes a board added through the API. */
export async function deleteBoard(id: string): Promise<boolean> {
  const response = await fetch(`${env.apiBase}/boards/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  if (response?.ok) await refreshUserBoards();
  return Boolean(response?.ok);
}
