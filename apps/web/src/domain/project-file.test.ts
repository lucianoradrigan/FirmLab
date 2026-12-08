import { describe, expect, it } from "vitest";
import { newProject } from "./integration";
import { projectFile, projectFileName, readProjectFile } from "./project-file";

const at = new Date("2026-12-08T10:00:00Z");
const project = newProject(
  "Estación meteorológica",
  {
    boards: ["arduino-uno-r3"],
    links: [],
    increments: [],
    parts: [{ id: "p", module: "bme280", board: "arduino-uno-r3", pins: { SDA: "PC4", SCL: "PC5" } }],
    code: { "arduino-uno-r3": "void setup() {}" },
  },
  at,
);

describe("a project file", () => {
  it("round-trips, with a file name from the project's name", () => {
    expect(readProjectFile(projectFile(project), new Set())).toEqual({ ok: true, project });
    expect(projectFileName(project)).toBe("estacion-meteorologica.firmlab.json");
  });

  it("comes in as a copy when the project is already here", () => {
    const r = readProjectFile(projectFile(project), new Set([project.id]), at);
    expect(r.ok && r.project.id !== project.id && r.project.name === project.name).toBe(true);
  });

  it("says why it cannot be read", () => {
    expect(readProjectFile("{", new Set())).toEqual({ ok: false, reason: "notJson" });
    expect(readProjectFile('{"format":"other"}', new Set())).toEqual({ ok: false, reason: "notProject" });
    expect(readProjectFile('{"format":"firmlab-project","version":9,"project":{}}', new Set())).toEqual({
      ok: false,
      reason: "newerVersion",
    });
    expect(readProjectFile('{"format":"firmlab-project","version":1,"project":{"id":1}}', new Set())).toEqual({
      ok: false,
      reason: "notProject",
    });
  });
});
