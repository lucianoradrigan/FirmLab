/** A mark of a picture as fractions of it: left, top, width, height. */
export type Mark = readonly [number, number, number, number];
export type Side = "start" | "end" | "above" | "below";

/** The number's own size on screen, and how wide each picture is there at least (visual.module.css). */
const NUMBER = 28;
const SHOWN = { wide: 760, phone: 318 } as const;

const meet = (a: Mark, b: Mark) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/**
 * Where each mark's number goes: beside it, or above or below, so that it covers neither what the
 * mark frames, nor its neighbours, nor their numbers. `ratio` is the picture's width over its height.
 */
export function numberSides(marks: readonly (Mark | null)[], ratio: number, size: "wide" | "phone"): (Side | null)[] {
  const w = NUMBER / SHOWN[size];
  const h = w * ratio;
  const placed: Mark[] = [];
  return marks.map((m, i) => {
    if (!m) return null;
    const [x, y, mw, mh] = m;
    const middle = y + mh / 2 - h / 2;
    const last = x + mw - w - 8 / SHOWN[size];
    const places: [Side, Mark, boolean][] = [
      ["start", [x - w, middle, w, h], x - w >= 0],
      ["end", [x + mw, middle, w, h], x + mw + w <= 1],
      ["above", [last, y - h * 0.8, w, h], true],
      ["below", [last, y + mh - h * 0.2, w, h], y + mh + h * 0.8 <= 1],
    ];
    const others = marks.filter((o, k): o is Mark => k !== i && o !== null);
    const fits = places.filter((p) => p[2]);
    const free = fits.find(([, box]) => ![...others, ...placed].some((o) => meet(box, o)));
    const [side, box] = free ?? (fits[0] as [Side, Mark, boolean]);
    placed.push(box);
    return side;
  });
}
