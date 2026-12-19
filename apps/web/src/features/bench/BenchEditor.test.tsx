import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, useState } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18n";
import enBench from "@/locales/en/bench.json";
import { labAssembly } from "@/content/lab-assemblies";
import type { Bench } from "@/domain/bench/model";
import { BenchEditor } from "./BenchEditor";

// Etapa 28B.3/28B.7: the bench editor in a browser without WebGL: it draws the bench from above
// (2D) and placing, wiring and the warnings work the same.

function Harness(props: { readonly start: Bench; readonly onChange?: (b: Bench) => void }) {
  const state = labAssembly("COL-01")!;
  const [bench, setBench] = useState(props.start);
  return (
    <BenchEditor
      state={state}
      bench={bench}
      onBench={(b) => {
        setBench(b);
        props.onChange?.(b);
      }}
      drawer={[{ key: "led", part: state.parts![0]! }, { key: "r", ohms: 220 }]}
      title="bench"
    />
  );
}

const empty: Bench = { breadboard: "protoboard-830", items: [], wires: [] };

describe("the bench editor (Etapa 28B)", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("en");
    await i18n.loadNamespaces(["bench", "parts"]);
    // the catalogue as the page gets it (the lazy loader gives this file an empty bundle in jsdom)
    i18n.addResourceBundle("en", "bench", enBench, true, true);
  });

  it("without WebGL it shows the bench from above and says so", async () => {
    render(
      <Suspense fallback={null}>
        <Harness start={empty} />
      </Suspense>,
    );
    expect((await screen.findAllByRole("img", { name: "bench" })).length).toBeGreaterThan(0);
    expect(screen.getByText(/cannot draw 3D/i)).toBeTruthy();
  });

  it("places a part from the drawer with the keyboard, and warns about the LED without its resistor", async () => {
    const user = userEvent.setup();
    let last: Bench = empty;
    render(
      <Suspense fallback={null}>
        <Harness start={empty} onChange={(b) => (last = b)} />
      </Suspense>,
    );
    const place = await screen.findByRole("button", { name: /Place LED/ });
    place.focus();
    await user.keyboard("{Enter}");
    expect(last.items.map((i) => i.part)).toEqual(["led"]);
    // the LED's legs are in the air: while building only a short would show (28.1.1); after a quiet
    // moment the warning appears
    const side = screen.getByRole("complementary");
    expect(within(side).getByText(/only a short is flagged/)).toBeTruthy();
    expect((await within(side).findAllByText(/not connected to anything/, {}, { timeout: 8000 })).length).toBeGreaterThan(0);
  }, 15000);

  it("connects two places with the keyboard lists, red for 5 V", async () => {
    const user = userEvent.setup();
    let last: Bench = empty;
    render(
      <Suspense fallback={null}>
        <Harness start={empty} onChange={(b) => (last = b)} />
      </Suspense>,
    );
    const from = await screen.findByRole("combobox", { name: "From" });
    const to = screen.getByRole("combobox", { name: "To" });
    await user.selectOptions(from, within(from).getAllByRole("option").find((o) => o.textContent === "5V")!);
    await user.selectOptions(to, within(to).getAllByRole("option").find((o) => /Rail \+/.test(o.textContent ?? ""))!);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(last.wires).toHaveLength(1);
    expect(last.wires[0]!.color).toBe("red");
  });
});
