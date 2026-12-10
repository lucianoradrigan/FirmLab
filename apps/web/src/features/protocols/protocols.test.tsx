import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { TRACKS } from "@/content/tracks";
import { FORMATS, PROTOCOLS as LINK_PROTOCOLS } from "@/domain/iot";
import { i18n, initI18n } from "@/i18n/i18n";
import { PROTOCOLS, protocolList } from "@/platform/protocol-registry";
import { ProtocolPage } from "./ProtocolPage";
import { ProtocolsPage } from "./ProtocolsPage";

const lessonIds = new Set(TRACKS.flatMap((t) => [...t.lessonIds]));

describe("the protocols the blocks speak", () => {
  beforeAll(async () => {
    await initI18n();
    await i18n.changeLanguage("en");
  });

  it("have a card for every protocol and format an IoT link can choose", () => {
    for (const id of [...LINK_PROTOCOLS, ...FORMATS]) expect(PROTOCOLS.has(id), id).toBe(true);
  });

  it("name only labs that exist", () => {
    for (const p of PROTOCOLS.values()) for (const lab of p.labs) expect(lessonIds.has(lab), `${p.id}: ${lab}`).toBe(true);
  });

  it("are listed from the wire to the message", () => {
    const ids = protocolList().map((p) => p.id);
    expect(ids.indexOf("i2c")).toBeLessThan(ids.indexOf("wifi"));
    expect(ids.indexOf("udp")).toBeLessThan(ids.indexOf("mqtt"));
    expect(ids.at(-1)).toBe("csv");
  });

  it("list page groups them by layer and links each card", () => {
    render(
      <MemoryRouter>
        <ProtocolsPage />
      </MemoryRouter>,
    );
    const transports = screen.getByRole("region", { name: "Transports" });
    expect(within(transports).getByRole("link", { name: /^UDP/ }).getAttribute("href")).toBe("/lessons/protocols/udp");
    expect(screen.getAllByRole("link", { name: /MQTT 3\.1\.1/ })).toHaveLength(1);
  });

  it("a card shows its facts, mistakes, labs, blocks and standard, in Spanish too", async () => {
    const mqtt = PROTOCOLS.get("mqtt");
    if (!mqtt) throw new Error("no mqtt");
    const { unmount } = render(
      <MemoryRouter>
        <ProtocolPage protocol={mqtt} chipHasBlock={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "MQTT 3.1.1" })).toBeTruthy();
    expect(screen.getByText("1883")).toBeTruthy();
    expect(screen.getByRole("link", { name: "IOT-02" }).getAttribute("href")).toBe("/lessons/IOT-02");
    expect(screen.getByText("firmlab-mqtt")).toBeTruthy();
    expect(screen.getByRole("link", { name: "MQTT Version 3.1.1 (OASIS Standard)" })).toBeTruthy();
    unmount();

    await i18n.changeLanguage("es");
    render(
      <MemoryRouter>
        <ProtocolPage protocol={mqtt} chipHasBlock={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Errores típicos" })).toBeTruthy();
    expect(screen.getByText(/Emisores y receptores nunca se conocen/)).toBeTruthy();
    await i18n.changeLanguage("en");
  });

  it("links the chip atlas only when the board's chip has that block", () => {
    const wifi = PROTOCOLS.get("wifi");
    if (!wifi) throw new Error("no wifi");
    const { unmount } = render(
      <MemoryRouter>
        <ProtocolPage protocol={wifi} chipHasBlock />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /datasheet/ }).getAttribute("href")).toBe("/datasheet/blocks/wifi");
    unmount();
    render(
      <MemoryRouter>
        <ProtocolPage protocol={wifi} chipHasBlock={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link", { name: /datasheet/ })).toBeNull();
  });
});
