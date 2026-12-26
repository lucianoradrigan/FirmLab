import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Part } from "@/domain/integration";
import { MODULES } from "@/platform/module-registry";
import { PartForm } from "./ChipForm";

function Host() {
  const chip = MODULES.get("bmi270")?.forms?.chip;
  const [part, setPart] = useState<Part>({ id: "p1", module: "bmi270", board: "esp32-s3-devkitc1", pins: {} });
  if (!chip) return null;
  return (
    <>
      <PartForm chip={chip} part={part} address={0x69} onChange={(options) => setPart({ ...part, options })} />
      <output>{JSON.stringify(part.options ?? {})}</output>
    </>
  );
}

describe("a project's part as a module or as a chip", () => {
  it("starts as the module; as a chip, each thing around it can be taken out and put back", async () => {
    render(<Host />);
    expect(await screen.findByRole<HTMLInputElement>("radio", { name: /Module/ })).toHaveProperty("checked", true);
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    await userEvent.click(screen.getByRole("radio", { name: /Bare chip/ }));
    expect(screen.getByText("SDO to the supply: address 0x69.")).toBeTruthy();
    const first = screen.getAllByRole("checkbox")[0];
    if (!first) throw new Error("no checkbox");
    await userEvent.click(first);
    const out = () => JSON.parse(screen.getByRole("status").textContent) as { form: string; omit?: string[] };
    expect(out()).toMatchObject({ form: "chip" });
    expect(out().omit).toHaveLength(1);
    await userEvent.click(first);
    expect(out().omit).toEqual([]);
  });
});
