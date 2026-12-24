import { afterEach, describe, expect, it, vi } from "vitest";
import * as z from "zod/mini";
import { courseBuildForMe, courseLipo, parseSwitch } from "./course-options";
import {
  apiBase,
  courseServer,
  fetchHealth,
  loadLocalConfig,
  normalizeServer,
  serviceOrigin,
  serviceUrl,
  setCourseServer,
} from "./services";

const config = (body: unknown, status = 200): typeof fetch =>
  () => Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(async () => {
  setCourseServer("");
  await loadLocalConfig(config({}, 404));
});

describe("course server", () => {
  it("accepts https servers and this computer, nothing else", () => {
    expect(normalizeServer(" https://embedded.example.edu/ ")).toBe("https://embedded.example.edu");
    expect(normalizeServer("https://uni.example.edu/embedded//")).toBe("https://uni.example.edu/embedded");
    expect(normalizeServer("http://localhost:8080")).toBe("http://localhost:8080");
    expect(normalizeServer("http://embedded.example.edu")).toBeNull();
    expect(normalizeServer("https://embedded.example.edu/?next=x")).toBeNull();
    expect(normalizeServer("https://user:pw@embedded.example.edu")).toBeNull();
    expect(normalizeServer("javascript:alert(1)")).toBeNull();
    expect(normalizeServer("embedded.example.edu")).toBeNull();
    expect(normalizeServer("")).toBeNull();
  });

  it("uses the guide's own services by default", () => {
    expect(courseServer()).toBeNull();
    expect(serviceUrl("/runner/health")).toBe("/api/runner/health");
  });

  it("asks no service for its health in Lite, and still asks everywhere else (C2.4)", async () => {
    const asked = vi.spyOn(globalThis, "fetch").mockImplementation(config({ ok: true }));
    const health = () => fetchHealth("/runner/health", z.object({ ok: z.boolean() }));
    await loadLocalConfig(config({ server: "", lite: true }));
    await expect(health()).rejects.toThrow("Lite");
    expect(asked).not.toHaveBeenCalled();

    setCourseServer("https://typed.example.edu");
    await expect(health()).resolves.toEqual({ ok: true });
    expect(asked.mock.calls[0]?.[0]).toBe("https://typed.example.edu/api/runner/health");

    setCourseServer("");
    await loadLocalConfig(config({ server: "" }));
    await expect(health()).resolves.toEqual({ ok: true });
    await loadLocalConfig(config({}, 404));
    await health();
    expect(asked).toHaveBeenCalledTimes(3);
    asked.mockRestore();
  });

  it("takes the launcher's server, and the reader's choice over it", async () => {
    await loadLocalConfig(config({ server: "https://launcher.example.edu" }));
    expect(apiBase()).toBe("https://launcher.example.edu/api");

    expect(setCourseServer("https://typed.example.edu")).toBe(true);
    expect(serviceUrl("/assistant/chat")).toBe("https://typed.example.edu/api/assistant/chat");

    expect(setCourseServer("")).toBe(true);
    expect(courseServer()).toBe("https://launcher.example.edu");
  });

  it("keeps the last good choice when an address is invalid", () => {
    expect(setCourseServer("https://typed.example.edu")).toBe(true);
    expect(setCourseServer("http://insecure.example.edu")).toBe(false);
    expect(courseServer()).toBe("https://typed.example.edu");
  });

  it("reads whether the course hides «Build it for me» (28.1.2)", async () => {
    await loadLocalConfig(config({ buildForMe: "no" }));
    expect(courseBuildForMe()).toBe(false);
    await loadLocalConfig(config({ lipo: "si" }));
    expect(courseLipo()).toBe(true);
    await loadLocalConfig(config({ lipo: "" }));
    expect(courseLipo()).toBeNull();
    await loadLocalConfig(config({ buildForMe: "" }));
    expect(courseBuildForMe()).toBeNull();
    await loadLocalConfig(config({ section: "colegio" }));
    expect(courseBuildForMe()).toBeNull();
    expect(parseSwitch("Sí")).toBe(true);
    expect(parseSwitch("off")).toBe(false);
  });

  it("ignores a missing, malformed or insecure local-config.json", async () => {
    await loadLocalConfig(() => Promise.reject(new TypeError("offline")));
    expect(courseServer()).toBeNull();
    await loadLocalConfig(config({ server: 42 }));
    expect(courseServer()).toBeNull();
    await loadLocalConfig(config({ server: "http://insecure.example.edu" }));
    expect(courseServer()).toBeNull();
  });

  it("says where a missing service would come from", () => {
    expect(serviceOrigin("localhost")).toBe("laptop");
    expect(serviceOrigin("127.0.0.1")).toBe("laptop");
    expect(serviceOrigin("embedded.example.edu")).toBe("hosted");
    setCourseServer("https://embedded.example.edu");
    expect(serviceOrigin("localhost")).toBe("course-server");
  });
});
