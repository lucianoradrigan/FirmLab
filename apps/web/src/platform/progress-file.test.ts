import { beforeEach, describe, expect, it } from "vitest";
import { exportProgress, importProgress, isProgressKey, progressFileName } from "./progress-file";

beforeEach(() => localStorage.clear());

describe("progress file", () => {
  it("carries the guide's progress and settings, not where the services run", () => {
    localStorage.setItem("esp-ticks", JSON.stringify({ "02-led": [1, 2] }));
    localStorage.setItem("firmlab.theory.read", JSON.stringify(["unit-1"]));
    localStorage.setItem("firmlab-server", JSON.stringify("https://course.example.edu"));
    localStorage.setItem("firmlab-user-boards", JSON.stringify({ boards: [] }));
    localStorage.setItem("someone-else", "1");
    const file = exportProgress(localStorage, new Date("2026-12-07T10:00:00Z"));
    expect(Object.keys(file.data).sort()).toEqual(["esp-ticks", "firmlab.theory.read"]);
    expect(file.exported).toBe("2026-12-07T10:00:00.000Z");
  });

  it("round-trips into another browser", () => {
    localStorage.setItem("esp-ticks", JSON.stringify({ "02-led": [1, 2] }));
    localStorage.setItem("esp-code-progress", JSON.stringify({ "02-led": { read: 3 } }));
    const text = JSON.stringify(exportProgress(localStorage));
    localStorage.clear();
    expect(importProgress(localStorage, text)).toEqual({ ok: true, keys: 2 });
    expect(JSON.parse(localStorage.getItem("esp-ticks") ?? "null")).toEqual({ "02-led": [1, 2] });
  });

  it("never lets a file change the course server, or write keys that are not progress", () => {
    const text = JSON.stringify({
      format: "firmlab-progress",
      version: 1,
      exported: "2026-12-07T10:00:00Z",
      data: {
        "firmlab-server": JSON.stringify("https://evil.example.com"),
        "other-app": "1",
        "esp-kit": "not json {",
        "esp-theme": JSON.stringify("dark"),
      },
    });
    expect(importProgress(localStorage, text)).toEqual({ ok: true, keys: 1 });
    expect(localStorage.getItem("firmlab-server")).toBeNull();
    expect(localStorage.getItem("other-app")).toBeNull();
    expect(localStorage.getItem("esp-kit")).toBeNull();
  });

  it("refuses anything that is not a progress file, writing nothing", () => {
    expect(importProgress(localStorage, "{")).toEqual({ ok: false, reason: "not-json" });
    expect(importProgress(localStorage, JSON.stringify({ data: { "esp-ticks": "{}" } }))).toEqual({ ok: false, reason: "not-progress" });
    expect(importProgress(localStorage, "x".repeat(3 * 1024 * 1024))).toEqual({ ok: false, reason: "too-big" });
    expect(localStorage.length).toBe(0);
  });

  it("loads a file exported before the rename, under the new key names", () => {
    localStorage.clear();
    const old = {
      format: "embedded-ia-progress",
      version: 1,
      exported: "2026-12-06T10:00:00.000Z",
      data: {
        "embedded-ia.theory.read": JSON.stringify(["unit-1"]),
        "embedded-ia-projects": JSON.stringify([]),
        "embedded-ia-server": JSON.stringify("https://evil.example.com"),
        "esp-ticks": JSON.stringify({ a: true }),
      },
    };
    expect(importProgress(localStorage, JSON.stringify(old))).toEqual({ ok: true, keys: 3 });
    expect(localStorage.getItem("firmlab.theory.read")).toBe(JSON.stringify(["unit-1"]));
    expect(localStorage.getItem("firmlab-projects")).toBe("[]");
    expect(localStorage.getItem("firmlab-server")).toBeNull();
    expect(localStorage.getItem("embedded-ia-server")).toBeNull();
  });

  it("names the file by date and knows its keys", () => {
    expect(progressFileName(new Date("2026-12-07T23:00:00Z"))).toBe("firmlab-progress-2026-12-07.json");
    expect(isProgressKey("esp-lesson")).toBe(true);
    expect(isProgressKey("firmlab-server")).toBe(false);
  });
});

it("leaves everything as it was when the file does not fit in the browser (C2.6)", () => {
  const kept = new Map([["esp-theme", '"light"']]);
  const full = {
    getItem: (k: string) => kept.get(k) ?? null,
    removeItem: (k: string) => void kept.delete(k),
    setItem: (k: string, v: string) => {
      if (v.length > 100) throw new DOMException("full", "QuotaExceededError");
      kept.set(k, v);
    },
  } as unknown as Storage;
  const file = { format: "firmlab-progress", version: 1, exported: "x", data: { "esp-theme": '"dark"', "esp-lang": '"es"', "firmlab-projects": `"${"x".repeat(200)}"` } };
  expect(importProgress(full, JSON.stringify(file))).toEqual({ ok: false, reason: "no-room" });
  expect([...kept]).toEqual([["esp-theme", '"light"']]);
});
