import { BUS_COLOR } from "./colors";
import type { Sheet } from "./layout";

// Etapa 20.5: the schematic as a one-page vector PDF, written by hand from the same display list
// as the SVG (no library): lines, boxes, polygons, circles (four Béziers) and Helvetica text in
// WinAnsi. Etapa 26.3: the page is the sheet's paper (A4 landscape, or the next size up), at its
// real size, with its frame and title block.

const S = (0.127 * 72) / 25.4; // schematic unit (0.127 mm) → PDF point
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const rgb = (hex: string) => {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => f(c / 255)).join(" ");
};

/** Text for a PDF string in WinAnsi: Latin-1 as is, the rest as close as it gets. */
export function pdfText(s: string): string {
  let out = "";
  for (const ch of s.replace(/Ω/g, "Ohm").replace(/[«»]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")) {
    const c = ch.codePointAt(0) ?? 63;
    if (ch === "(" || ch === ")" || ch === "\\") out += `\\${ch}`;
    else if (c >= 32 && c < 127) out += ch;
    else if (c >= 160 && c <= 255) out += `\\${c.toString(8).padStart(3, "0")}`;
    else out += "?";
  }
  return out;
}

export function schematicPdf(sheet: Sheet, title: string): Uint8Array {
  const H = sheet.height;
  const X = (x: number) => f(x * S);
  const Y = (y: number) => f((H - y) * S);
  const ops: string[] = ["1 J 1 j 0.5 w"];
  for (const it of sheet.items) {
    const color = it.bus ? rgb(BUS_COLOR[it.bus]) : "0.13 0.16 0.2";
    ops.push(`${color} RG ${color} rg`);
    const n = it.n;
    switch (it.kind) {
      case "line":
        ops.push(`${X(n[0] ?? 0)} ${Y(n[1] ?? 0)} m ${X(n[2] ?? 0)} ${Y(n[3] ?? 0)} l S`);
        break;
      case "rect":
        ops.push(`${X(n[0] ?? 0)} ${Y((n[1] ?? 0) + (n[3] ?? 0))} ${f((n[2] ?? 0) * S)} ${f((n[3] ?? 0) * S)} re S`);
        break;
      case "poly": {
        const pts: string[] = [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push(`${X(n[i] ?? 0)} ${Y(n[i + 1] ?? 0)} ${i === 0 ? "m" : "l"}`);
        ops.push(`${pts.join(" ")} h ${it.fill ? "B" : "S"}`);
        break;
      }
      case "circle": {
        const [cx = 0, cy = 0, r = 0] = n;
        const paint = it.fill ? "B" : "S";
        const k = 0.5523 * r;
        ops.push(
          `${X(cx + r)} ${Y(cy)} m ${X(cx + r)} ${Y(cy - k)} ${X(cx + k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c`,
          `${X(cx - k)} ${Y(cy - r)} ${X(cx - r)} ${Y(cy - k)} ${X(cx - r)} ${Y(cy)} c`,
          `${X(cx - r)} ${Y(cy + k)} ${X(cx - k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c`,
          `${X(cx + k)} ${Y(cy + r)} ${X(cx + r)} ${Y(cy + k)} ${X(cx + r)} ${Y(cy)} c ${paint}`,
        );
        break;
      }
      case "text": {
        const size = (it.size ?? 10) * S;
        const text = it.text ?? "";
        // Helvetica is about 0.5 em wide per character: enough to centre or right-align.
        const w = text.length * size * 0.5;
        const dx = it.anchor === "middle" ? -w / 2 : it.anchor === "end" ? -w : 0;
        if (it.role === "label") ops.push("0 0 0 rg");
        ops.push(`BT /${it.role === "title" || it.bold ? "F2" : "F1"} ${f(size)} Tf ${f((n[0] ?? 0) * S + dx)} ${Y(n[1] ?? 0)} Td (${pdfText(text)}) Tj ET`);
        break;
      }
    }
  }
  const content = ops.join("\n");
  const W = f(sheet.width * S);
  const Hp = f(sheet.height * S);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${Hp}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Title (${pdfText(title)}) /Producer (FirmLab) >>`,
  ];
  let body = "%PDF-1.4\n%âãÏÓ\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every character is one byte (Latin-1 at most): the offsets above are byte offsets.
  return Uint8Array.from(body, (ch) => ch.charCodeAt(0) & 255);
}
