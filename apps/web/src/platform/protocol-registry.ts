// The communication protocols (packs/protocols/<id>/protocol.json), validated once at start-up:
// the reference cards of Labs › Protocols, and what an IoT link's protocol and format point at.
import { PROTOCOL_LAYERS, type ProtocolPack, ProtocolPackSchema } from "@firmlab/pack-schema/protocol";
import * as z from "zod/mini";

const PACKS = import.meta.glob<unknown>("../../../../packs/protocols/*/protocol.json", { eager: true, import: "default" });

export function loadProtocols(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, ProtocolPack> {
  const protocols = new Map<string, ProtocolPack>();
  for (const [path, json] of Object.entries(packs)) {
    const parsed = ProtocolPackSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid protocol ${path}:\n${z.prettifyError(parsed.error)}`);
    protocols.set(parsed.data.id, parsed.data);
  }
  return protocols;
}

export const PROTOCOLS = loadProtocols(PACKS);

/** The protocols in reading order: from the wire to the message (bus, radio, transport, application, format). */
const ORDER = ["i2c", "spi", "wifi", "ble", "espnow", "udp", "tcp", "mqtt", "protobuf", "json", "csv"];
const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

export const protocolList = (): readonly ProtocolPack[] =>
  [...PROTOCOLS.values()].sort(
    (a, b) => PROTOCOL_LAYERS.indexOf(a.layer) - PROTOCOL_LAYERS.indexOf(b.layer) || rank(a.id) - rank(b.id) || a.id.localeCompare(b.id),
  );
