import { packForMcu } from "@/platform/board-registry";
import type { RefDoc } from "./schema";

// The official documents behind each part of the reference, from the board pack's datasheets
// (packs/boards/<id>/board.json, `refDocs`): the chip datasheet and the TRM are the URLs the
// reference's §X4.5 "Related Documentation" lists; the appendices come from the TRM.
const REF_DOCS = ["A", "M", "C", "T", "X"] as const satisfies readonly RefDoc[];

function officialDocs(): Readonly<Record<RefDoc, string>> {
  // The reference reader is Espressif's ESP32-S3 TRM: its documents are listed in an ESP32-S3 pack.
  const pack = packForMcu("esp32s3");
  const urlOf = (doc: RefDoc) => {
    const sheet = pack.datasheets.find((d) => d.refDocs?.includes(doc));
    if (!sheet) throw new Error(`Board ${pack.id}: no datasheet for reference "${doc}"`);
    return sheet.url;
  };
  return Object.fromEntries(REF_DOCS.map((doc) => [doc, urlOf(doc)])) as Record<RefDoc, string>;
}

export const OFFICIAL_DOCS = officialDocs();
