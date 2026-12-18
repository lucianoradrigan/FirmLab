import { describe, expect, it } from "vitest";
import { groupKit, teacherModeOf } from "./teacher";

describe("teacher mode", () => {
  it("is a switch without a login, and the login's teacher role with one", () => {
    expect(teacherModeOf(null, false)).toEqual({ kind: "switch", on: false });
    expect(teacherModeOf(null, true)).toEqual({ kind: "switch", on: true });
    expect(teacherModeOf({ section: null, teachers: "open", teacher: true }, true)).toEqual({ kind: "switch", on: true });
    // With a login, the switch in the browser does not count.
    expect(teacherModeOf({ section: "colegio", teachers: "login", teacher: false }, true)).toEqual({ kind: "login", on: false });
    expect(teacherModeOf({ section: "colegio", teachers: "login", teacher: true }, false)).toEqual({ kind: "login", on: true });
  });

  it("lists a group's kit: each part as many times as the project that needs most", () => {
    const kit = new Map(groupKit().map((m) => [m.item, m.qty]));
    expect(kit.get("uno")).toBe(1);
    expect(kit.get("led")).toBe(3);
    expect(kit.get("r220")).toBe(3);
    expect(kit.get("servo")).toBe(1);
    expect(kit.get("jumpers")).toBe(10);
  });
});
