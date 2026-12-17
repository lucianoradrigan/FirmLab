import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { VERSION } from "./version";

const root = resolve(__dirname, "../../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("the version", () => {
  it("is the root package's and the newest entry of both CHANGELOGs", () => {
    expect((JSON.parse(read("package.json")) as { version: string }).version).toBe(VERSION);
    for (const log of ["CHANGELOG.md", "CHANGELOG.es.md"]) expect(read(log).match(/^## (\d+\.\d+\.\d+)/m)?.[1]).toBe(VERSION);
  });
});
