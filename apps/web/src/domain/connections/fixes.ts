import type { Part, ProjectState } from "../integration";
import type { Catalog, WiringWarning } from "../project-wiring";
import { connectPart, freeAddress, pinChoices, uartRole } from "./autowire";

// Etapa 26.2: the one-click fix of a wiring warning, when there is one: the divider or the level
// shifter a 5 V part needs (as real parts, in the netlist, the schematic and the parts list), the
// pull-ups back, a free address or chip select, the wires of a UART crossed. Pure: the project
// after the fix, or null when FirmLab cannot settle it alone.

const setPart = (p: ProjectState, id: string, change: (part: Part) => Part): ProjectState => ({
  ...p,
  parts: (p.parts ?? []).map((x) => (x.id === id ? change(x) : x)),
});

/** Give a part's signal the best free pin again (or every unwired signal of the part). */
function rewire(p: ProjectState, cat: Catalog, partId: string, signals?: readonly string[]): ProjectState | null {
  const part = p.parts?.find((x) => x.id === partId);
  const mod = part ? cat.module(part.module) : undefined;
  if (!part || !mod) return null;
  const pins = { ...part.pins };
  for (const s of mod.signals) {
    if (signals ? !signals.includes(s.name) : pins[s.name]) continue;
    delete pins[s.name];
    const state = setPart(p, partId, (x) => ({ ...x, pins }));
    const used = new Set(Object.values(pins));
    const pick = pinChoices(state, cat, part.board, partId, s.needs).find((c) => (c.level === "best" || c.level === "ok") && !used.has(c.pin));
    if (!pick) return null;
    pins[s.name] = pick.pin;
  }
  return setPart(p, partId, (x) => ({ ...x, pins }));
}

export function fixOf(p: ProjectState, cat: Catalog, w: WiringWarning): ProjectState | null {
  switch (w.kind) {
    case "overVoltage":
      return setPart(p, w.part, (x) => ({ ...x, options: { ...x.options, divider: true } }));
    case "logicLow":
      return setPart(p, w.part, (x) => ({ ...x, options: { ...x.options, levelShifter: true } }));
    case "pinPower":
      return setPart(p, w.part, (x) => ({ ...x, options: { ...x.options, power: "separate" } }));
    case "i2cNoPullups": {
      const pullups = { ...p.pullups };
      delete pullups[w.board];
      return { ...p, pullups };
    }
    case "chipMissing":
    case "chipSupply": {
      const id = w.id;
      if (id === undefined) return null;
      const omit = p.parts?.find((x) => x.id === w.part)?.options?.omit;
      if (!omit?.includes(id)) return null;
      return setPart(p, w.part, (x) => ({ ...x, options: { ...x.options, omit: omit.filter((o) => o !== id) } }));
    }
    case "unwired": {
      const part = p.parts?.find((x) => x.id === w.part);
      if (!part) return null;
      const c = connectPart(p, cat, { ...part, pins: Object.fromEntries(Object.entries(part.pins).filter(([, v]) => v)) });
      return c.missing.includes(w.signal) ? null : setPart(p, w.part, (x) => ({ ...x, pins: { ...c.pins, ...Object.fromEntries(Object.entries(x.pins).filter(([, v]) => v)) } }));
    }
    case "wrongPin":
    case "avoidPin":
    case "notAPin":
      return rewire(p, cat, w.part, [w.signal]);
    case "csShared":
    case "pinTaken": {
      // The last part on the pin moves; links keep theirs.
      const users = w.kind === "csShared" ? w.parts : w.users.filter((u) => !u.startsWith("link:"));
      const last = users[users.length - 1];
      const part = p.parts?.find((x) => x.id === last);
      const mod = part ? cat.module(part.module) : undefined;
      if (!part || !mod || users.length < (w.kind === "csShared" ? 2 : 1)) return null;
      const signals = mod.signals.filter((s) => part.pins[s.name] === w.pin).map((s) => s.name);
      return rewire(p, cat, part.id, signals);
    }
    case "addressClash": {
      const last = w.parts[w.parts.length - 1];
      const part = p.parts?.find((x) => x.id === last);
      const mod = part ? cat.module(part.module) : undefined;
      if (!part || !mod) return null;
      const address = freeAddress(p, cat, { ...part, address: undefined }, mod);
      return address === undefined || address === w.address ? null : setPart(p, part.id, (x) => ({ ...x, address }));
    }
    case "uartSame": {
      const link = p.links[w.link];
      const wire = link?.wires?.[w.wire];
      if (!link || !wire) return null;
      // Swap the far end with the other wire's far end, if that makes both crossed.
      const other = link.wires?.findIndex((o, i) => i !== w.wire && uartRole(cat, link.to, o.to) !== uartRole(cat, link.to, wire.to));
      if (other === undefined || other < 0) return null;
      const wires = [...(link.wires ?? [])];
      const a = wires[w.wire];
      const b = wires[other];
      if (!a || !b) return null;
      wires[w.wire] = { from: a.from, to: b.to };
      wires[other] = { from: b.from, to: a.to };
      return { ...p, links: p.links.map((l, i) => (i === w.link ? { ...l, wires } : l)) };
    }
    default:
      return null;
  }
}
