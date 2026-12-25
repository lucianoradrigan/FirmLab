import { describe, expect, it } from "vitest";
import { newProject, PROJECT_SCHEMA } from "./integration";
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

describe("a file with a name every object has (C2.6)", () => {
  it("is not a project: its page could not be drawn", () => {
    const bad = { ...project, parts: [{ id: "p", module: "toString", board: "arduino-uno-r3", pins: {} }] };
    expect(readProjectFile(projectFile(bad), new Set())).toEqual({ ok: false, reason: "notProject" });
  });
});

describe("a file from before Etapa 26", () => {
  it("still opens: a version-1 file with a schema-2 project comes in at the current schema", () => {
    const old = JSON.stringify({
      format: "firmlab-project",
      version: 1,
      project: { schema: 2, id: "f1", name: "Viejo", created: "2026-12-01T00:00:00.000Z", updated: "2026-12-01T00:00:00.000Z", boards: ["arduino-uno-r3"], links: [], increments: [], snapshots: [], parts: [{ id: "p1", module: "led", board: "arduino-uno-r3", pins: { ANODE: "PB5" } }] },
    });
    const r = readProjectFile(old, new Set());
    expect(r.ok && r.project.schema).toBe(PROJECT_SCHEMA);
    expect(r.ok && r.project.parts?.[0]?.pins).toEqual({ ANODE: "PB5" });
  });
});
