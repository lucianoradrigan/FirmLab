import { afterEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { assistantHealthQuery } from "@/domain/assistant/assistant-api";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { healthQuery } from "@/features/pcb/api";
import { loadLocalConfig } from "./services";
import { refreshUserBoards } from "./user-boards";
import { refreshUserParts } from "./user-parts";

const config = (body: unknown): typeof fetch => () => Promise.resolve(new Response(JSON.stringify(body)));

afterEach(async () => {
  vi.restoreAllMocks();
  queryClient.clear();
  await loadLocalConfig(config({}));
});

async function start(lite: boolean) {
  await loadLocalConfig(config({ server: "", ...(lite ? { lite } : {}) }));
  const asked = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 503 }));
  const errors = vi.spyOn(console, "error").mockReturnValue();
  await Promise.all([refreshUserBoards(), refreshUserParts(), ...[healthQuery, runnerHealthQuery, assistantHealthQuery].map((q) => queryClient.fetchQuery(q as typeof healthQuery).catch(() => null))]);
  return { asked: asked.mock.calls.length, errors: errors.mock.calls.length };
}

it("Lite starts without asking for a service or writing an error (C2.4)", async () => {
  expect(await start(true)).toEqual({ asked: 0, errors: 0 });
});

it("anywhere else it asks for all of them, and says which ones fail", async () => {
  expect(await start(false)).toEqual({ asked: 5, errors: 3 });
});
