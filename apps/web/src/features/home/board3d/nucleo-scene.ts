// The NUCLEO-G474RE (MB1367) as an illustrated 3D model: the ST-LINK/V3E end with its USB port,
// the STM32G474RE in its LQFP64, B1 USER and B2 RESET, the green LD2, the Arduino Uno V3 sockets
// (labelled from the board pack) and the ST morpho pin rows along both edges.
// Sizes from UM2505 (70 × 82.5 mm).
import type * as Three from "three";
import { type Board, boardHeader, pinLabel } from "@/domain/board";
import { definePalette } from "@/lib/palette";
import type { Stage3d, ThreeModule } from "@/ui/stage3d/stage3d";
import { finish, type FinishKind } from "@/ui/stage3d/finish";
import { glowTexture } from "@/ui/stage3d/toon";
import type { BoardScene } from "./scene";

const colours = definePalette({
  pcb: "--pcb",
  edge: "--pcb-edge",
  silk: "--silk",
  silkDim: "--silk-dim",
  pad: "--pad",
  gold: "--gold",
  metal: "--metal",
  metalDark: "--metal-dark",
  plastic: "--plastic",
  hotspot: "--hotspot",
  fGold: "--finish-gold",
  fEpoxy: "--finish-epoxy",
  fMetal: "--finish-metal",
  fMetalLight: "--finish-metal-light",
  fPlastic: "--finish-plastic",
  fHole: "--finish-hole",
  blue: "--part-blue",
  green: "--part-green",
  power: "--danger",
  white: "--card-white",
  mono: "--font-mono",
});

// 1 unit = 10 mm. ST-LINK end (USB) at -x, top face at y = 0.
const L = 8.25;
const W = 7.0;
const H = 0.16;
const PITCH = 0.254;
/** The Arduino sockets: one row per side, the first pin nearest the ST-LINK end. */
const SOCKET_X0 = -1.2;
const SOCKET_Z = W / 2 - 0.75;
const socketX = (i: number, gap: number) => SOCKET_X0 + i * PITCH + gap;

/** The parts this model can light up. Where each callout points is the board pack's (parts[].anchor). */
// Etapa 14.7: positions along the board (x, scene units of 10 mm from the centre, negative towards
// the ST-LINK) from UM2505's MB1367 rev. D top layout (figure 4) and mechanical drawing (figure 6).
export const BUTTONS_X = -1.2;
export const LD2_X = -1.1;
export const MCU_X = 1.7;

export const NUCLEO_PARTS = ["stlink", "user-button", "user-led", "mcu", "arduino"] as const;

type Part = (typeof NUCLEO_PARTS)[number];
type Toon = Three.MeshPhysicalMaterial;

/** Where each pin of one side sits along x: a gap between the two sockets of a side. */
function sidePins(pack: Board, side: "L" | "R"): { name: string; x: number }[] {
  const out: { name: string; x: number }[] = [];
  let gap = 0;
  let i = 0;
  for (const header of pack.headers.filter((h) => h.side === side)) {
    for (const name of header.pins) out.push({ name, x: socketX(i++, gap) });
    gap += PITCH * 1.5;
  }
  return out;
}

export function buildNucleoScene(T: ThreeModule, S: Stage3d, pack: Board): BoardScene {
  const C = colours();
  const board = new T.Group();
  S.scene.add(board);
  const parts: Record<Part, Toon[]> = {
    stlink: [],
    "user-button": [],
    "user-led": [],
    mcu: [],
    arduino: [],
  };
  const mat = (part: Part | null, kind: FinishKind, color: string, extra: Three.MeshPhysicalMaterialParameters = {}) => {
    const m = finish(T, kind, color, extra);
    if (part) parts[part].push(m);
    return m;
  };
  const mesh = (
    geo: Three.BufferGeometry,
    material: Three.Material | Three.Material[],
    x: number,
    y: number,
    z: number,
    outline = true,
  ) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    m.userData.noOutline = !outline;
    board.add(m);
    return m;
  };

  const left = sidePins(pack, "L");
  const right = sidePins(pack, "R");

  // The board, with the pack's pin labels printed beside the sockets.
  const top = finish(T, "mask", C.white, { map: silkscreen(T, C, pack, left, right) });
  const side = finish(T, "edge", C.edge);
  mesh(new T.BoxGeometry(L, H, W), [side, side, top, finish(T, "mask", C.pcb), side, side], 0, -H / 2, 0);

  // ST-LINK/V3E: its USB receptacle at the board's end and its own MCU.
  const shell = mat("stlink", "metal", C.fMetal);
  mesh(new T.BoxGeometry(0.75, 0.32, 0.9), shell, -L / 2 + 0.3, 0.16, 0);
  mesh(new T.BoxGeometry(0.02, 0.18, 0.7), mat("stlink", "hole", C.fHole), -L / 2 - 0.08, 0.16, 0, false);
  mesh(new T.BoxGeometry(0.7, 0.1, 0.7), mat("stlink", "epoxy", C.fEpoxy), -3.0, 0.05, 1.3);
  // COM LED (LD1, red-green) and the 5V power LED (LD3).
  const powerLed = finish(T, "led", C.power, { emissive: new T.Color(C.power), emissiveIntensity: 0.8 });
  mesh(new T.BoxGeometry(0.16, 0.06, 0.09), powerLed, -3.0, 0.03, -1.4, false);

  // B1 USER (blue cap) and B2 RESET (black cap), 12 mm towards the ST-LINK from the board's centre
  // (UM2505, figures 4 and 6, MB1367 rev. D layout: 29.2 mm from the ST-LINK edge of 82.5 mm).
  for (const [z, cap] of [
    [-1.0, C.blue],
    [-2.0, C.fPlastic],
  ] as const) {
    mesh(new T.BoxGeometry(0.6, 0.18, 0.6), mat("user-button", "metal", C.fMetal), BUTTONS_X, 0.09, z);
    mesh(new T.CylinderGeometry(0.18, 0.18, 0.14, 24), mat("user-button", "plastic", cap), BUTTONS_X, 0.25, z);
  }

  // LD2, the green user LED on PA5; it blinks like the Nucleo's demo firmware.
  const ledMat = mat("user-led", "led", C.green, { emissive: new T.Color(C.green), emissiveIntensity: 0.9 });
  mesh(new T.BoxGeometry(0.16, 0.07, 0.09), ledMat, LD2_X, 0.035, 1.6, false);
  const glowMat = new T.SpriteMaterial({
    map: glowTexture(T),
    color: new T.Color(C.green),
    blending: T.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const glow = new T.Sprite(glowMat);
  glow.position.set(LD2_X, 0.15, 1.6);
  glow.scale.setScalar(0.8);
  board.add(glow);

  // The STM32G474RE: a 10 × 10 mm LQFP64 with gull-wing leads on four sides.
  const chip = mat("mcu", "epoxyPrinted", C.fEpoxy, { map: chipLabel(T, C) });
  mesh(new T.BoxGeometry(1.0, 0.14, 1.0), [chip, chip, chip, chip, chip, chip], MCU_X, 0.07, 0);
  const lead = mat("mcu", "metalLight", C.fMetalLight);
  for (let i = 0; i < 16; i++) {
    const o = -0.375 + i * 0.05;
    mesh(new T.BoxGeometry(0.1, 0.02, 0.025), lead, MCU_X - 0.55, 0.01, o, false);
    mesh(new T.BoxGeometry(0.1, 0.02, 0.025), lead, MCU_X + 0.55, 0.01, o, false);
    mesh(new T.BoxGeometry(0.025, 0.02, 0.1), lead, MCU_X + o, 0.01, -0.55, false);
    mesh(new T.BoxGeometry(0.025, 0.02, 0.1), lead, MCU_X + o, 0.01, 0.55, false);
  }
  // The 24 MHz crystal (X3), about 10 mm past the MCU towards the Arduino end (UM2505, figure 4).
  mesh(new T.BoxGeometry(0.32, 0.08, 0.2), finish(T, "metalLight", C.fMetalLight), MCU_X + 1.0, 0.04, 0.6);

  // Arduino Uno V3 sockets: black female headers, one per pack header.
  const socket = mat("arduino", "plastic", C.fPlastic);
  const hole = finish(T, "hole", C.fHole);
  for (const [pins, z, sideId] of [
    [left, SOCKET_Z, "L"],
    [right, -SOCKET_Z, "R"],
  ] as const) {
    let at = 0;
    for (const header of pack.headers.filter((h) => h.side === sideId)) {
      const row = pins.slice(at, at + header.pins.length);
      at += header.pins.length;
      const first = row[0]?.x ?? 0;
      const last = row[row.length - 1]?.x ?? 0;
      mesh(new T.BoxGeometry(last - first + PITCH, 0.85, PITCH), socket, (first + last) / 2, 0.425, z);
    }
    for (const { x } of pins) mesh(new T.BoxGeometry(0.08, 0.01, 0.08), hole, x, 0.855, z, false);
  }

  // ST morpho: two male rows (19 × 2) along each long edge, pins up.
  const morphoPin = mat(null, "gold", C.fGold);
  const pinGeo = new T.BoxGeometry(0.064, 0.6, 0.064);
  for (const z of [W / 2 - 0.2, W / 2 - 0.2 - PITCH, -(W / 2 - 0.2), -(W / 2 - 0.2 - PITCH)]) {
    mesh(new T.BoxGeometry(19 * PITCH, 0.25, PITCH), finish(T, "plastic", C.fPlastic), -0.5 + 9 * PITCH, 0.125, z);
    for (let i = 0; i < 19; i++) mesh(pinGeo, morphoPin, -0.5 + i * PITCH, 0.3, z, false);
  }

  let lit: Part | null = null;
  const hotspot = new T.Color(C.hotspot);
  const black = new T.Color(0);

  const frame = (t: number) => {
    // LD2 blinks at 1 Hz; steady when motion is down.
    const on = S.reduce || Math.floor(t * 2) % 2 === 0;
    ledMat.emissiveIntensity = on ? 0.9 : 0.05;
    glowMat.opacity = on ? 1 : 0;
    glow.scale.setScalar(lit === "user-led" ? 1.4 : 0.8);
    const pulse = S.reduce ? 0.35 : 0.25 + 0.15 * Math.sin(t * 5);
    for (const [part, list] of Object.entries(parts) as [Part, Toon[]][]) {
      if (part === "user-led") continue;
      for (const m of list) {
        m.emissive.copy(part === lit ? hotspot : black);
        m.emissiveIntensity = part === lit ? pulse : 0;
      }
    }
  };
  S.onFrame(frame);

  return {
    highlight(part) {
      lit = (NUCLEO_PARTS as readonly (string | null)[]).includes(part) ? (part as Part) : null;
    },
    frame,
    root: board,
    ready: () => true,
  };
}

/** The printed face: socket labels from the pack, header names and the board markings. */
function silkscreen(
  T: ThreeModule,
  C: ReturnType<typeof colours>,
  pack: Board,
  left: readonly { name: string; x: number }[],
  right: readonly { name: string; x: number }[],
): Three.CanvasTexture {
  const k = 2048 / L;
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = Math.round(W * k);
  const g = c.getContext("2d");
  const tex = new T.CanvasTexture(c);
  if (!g) return tex;
  const px = (x: number) => (x + L / 2) * k;
  const pz = (z: number) => (z + W / 2) * k;
  g.fillStyle = C.pcb;
  g.fillRect(0, 0, c.width, c.height);
  const font = C.mono || "monospace";

  // The ST-LINK part is cut off from the target by a perforated line.
  g.strokeStyle = C.silkDim;
  g.lineWidth = 5;
  g.setLineDash([18, 14]);
  g.beginPath();
  g.moveTo(px(-2.5), 0);
  g.lineTo(px(-2.5), c.height);
  g.stroke();
  g.setLineDash([]);

  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const [pins, labelZ] of [
    [left, SOCKET_Z - 0.32],
    [right, -SOCKET_Z + 0.32],
  ] as const) {
    for (const { name, x } of pins) {
      g.save();
      g.translate(px(x), pz(labelZ));
      g.rotate(-Math.PI / 2);
      g.fillStyle = C.silk;
      g.font = `600 ${Math.round(0.075 * k)}px ${font}`;
      g.fillText(pinLabel(pack, name).split(" ")[0] ?? name, 0, 0);
      g.restore();
    }
  }
  for (const h of pack.headers) {
    const pins = h.side === "L" ? left : right;
    const names = boardHeader(pack, h.side);
    const at = pins[names.indexOf(h.pins[0] ?? "")];
    if (!at) continue;
    g.fillStyle = C.silkDim;
    g.font = `700 ${Math.round(0.09 * k)}px ${font}`;
    g.fillText(h.id, px(at.x - 0.15), pz(h.side === "L" ? SOCKET_Z - 0.7 : -SOCKET_Z + 0.7));
  }

  g.fillStyle = C.silk;
  g.font = `700 ${Math.round(0.2 * k)}px ${font}`;
  g.fillText(pack.display.short, px(1.4), pz(-1.3));
  g.font = `600 ${Math.round(0.09 * k)}px ${font}`;
  g.fillText("ST-LINK V3E", px(-3.3), pz(-0.9));
  g.fillText("B1 USER", px(BUTTONS_X + 0.55), pz(-1.0));
  g.fillText("B2 RESET", px(BUTTONS_X + 0.6), pz(-2.0));
  g.fillText("LD2", px(LD2_X), pz(1.35));
  return tex;
}

/** The chip's marking. */
function chipLabel(T: ThreeModule, C: ReturnType<typeof colours>): Three.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  const tex = new T.CanvasTexture(c);
  if (!g) return tex;
  g.fillStyle = C.plastic;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = C.silkDim;
  const font = C.mono || "monospace";
  g.textAlign = "center";
  g.font = `700 30px ${font}`;
  g.fillText("STM32", 128, 100);
  g.font = `600 26px ${font}`;
  g.fillText("G474RET6", 128, 140);
  g.beginPath();
  g.arc(36, 36, 10, 0, Math.PI * 2);
  g.fill();
  return tex;
}
